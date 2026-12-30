import { type Answering, answerQuestion, type MeetingNote, notesIn } from '@eara/agent';
import { formatAnswer } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentOperations, ChatRef, Clock, JobPayload, JobQueue, TeamStore } from '@eara/core';
import { z } from 'zod';
import { NotYetError } from '../../common/errors/not-yet.ts';
import type { JobHandler } from '../../common/types/jobs.ts';
import { MINUTE_MS } from '../../common/utils/time.ts';
import { orLimitReached } from '../limits.ts';
import { type Personal, type PersonalMessage, unreachable } from '../personal.ts';
import type { Tell } from '../tell.ts';

// What people asked Eara to note in a meeting, once it is over. Each person hears only of their
// own notes, privately.

type Notes = Pick<AgentOperations, 'appliedIn'>;

/**
 * What was asked with the last words may still be on its way to a note. The agent has 20 seconds for
 * it, so by then it is noted or given up.
 */
const LAST_WORDS_MS = MINUTE_MS;

/** One job for each member with notes, so one that fails doesn't hold up the others. */
export function meetingNotesHandler(deps: {
  team: Pick<TeamStore, 'memberAddresses'>;
  operations: Notes;
  jobs: JobQueue;
  clock: Clock;
}): JobHandler<'meeting_notes'> {
  return {
    run: async (job) => {
      const { botId, scope, title, endedAt } = job.payload;
      if (deps.clock.now().getTime() - Date.parse(endedAt) < LAST_WORDS_MS) throw new NotYetError();
      const { workspaceId } = scope;
      let people = 0;
      for (const { personId } of await deps.team.memberAddresses(scope)) {
        const member = { workspaceId, personId };
        const notes = await notesIn(deps.operations, member, refsOf(botId));
        if (notes.length === 0) continue;
        await deps.jobs.enqueue(
          {
            kind: 'personal_notes',
            dedupeKey: `${botId}:${personId}`,
            workspaceId,
            payload: { botId, scope: member, title },
          },
          deps.clock.now(),
        );
        people += 1;
      }
      logInfo('meeting notes to do', { jobId: job.id, people });
    },
  };
}

interface PersonalNotesDeps {
  team: Pick<TeamStore, 'privateChat'>;
  operations: Notes;
  personal: Personal;
  tell: Tell;
  answering: Answering;
}

const Progress = z.object({ told: z.boolean() });

/** What becomes of the notes Eara can do itself. */
const STARTING = "I'm starting on this now:";
const ASK_ME =
  "I can do this for you. Ask me in a chat, and link one on the Channels page if you haven't:";
const COULD_NOT = "I said I'd start on this, but I couldn't. Please ask me again in our chat:";

/** Sends someone their notes, then starts on those Eara can do, in the same chat. */
export function personalNotesHandler(deps: PersonalNotesDeps): JobHandler<'personal_notes'> {
  const theirNotes = ({ botId, scope }: JobPayload<'personal_notes'>) =>
    notesIn(deps.operations, scope, refsOf(botId));

  return {
    run: async (job, progress) => {
      const { scope, title } = job.payload;
      const notes = await theirNotes(job.payload);
      if (notes.length === 0) return;

      const chat = await deps.team.privateChat(scope);
      if (!wasTold(job.state)) {
        const sent = await deps.personal.send(scope, messageOf(job.id, title, notes));
        if (sent === null) throw unreachable();
        await progress.save({ told: true }, scope.workspaceId);
        logInfo('notes sent', { jobId: job.id, notes: notes.length, sent });
        if (sent !== 'chat') return;
      }

      const doable = notes.filter(({ canDo }) => canDo);
      if (doable.length === 0) return;
      // They were told it would go on there, so it can't end in silence.
      if (chat === null) throw unreachable();
      const answer = await orLimitReached(
        answerQuestion(deps.answering, {
          scope,
          surface: 'chat',
          origin: chat.channel,
          channelRef: conversationRef(chat),
          question: toDo(title, doable),
          place: { kind: 'direct', name: null },
          requestKey: `job:${job.id}`,
          startsNew: true,
          // A name can be faked in a meeting, so a note alone is never enough to change anything.
          asksFirst: true,
        }),
      );
      if (!(await deps.tell(chat, formatAnswer(answer, chat.channel)))) throw unreachable();
    },

    /** Their chat didn't take the notes, or the work Eara said it would start on failed. */
    giveUp: async (job) => {
      const { scope, title } = job.payload;
      const notes = await theirNotes(job.payload);
      const doable = notes.filter(({ canDo }) => canDo);
      const text = wasTold(job.state)
        ? notesText(title, doable, COULD_NOT)
        : notesText(title, notes, ASK_ME);
      const message = { subject: subjectOf(title), text, key: keyOf(job.id) };
      // Their chat may be what fails, and an email can still reach them.
      const sent = await deps.personal.send(scope, message).catch(() => null);
      if (sent === null && !(await deps.personal.byEmail(scope, message))) throw unreachable();
    },
  };
}

const wasTold = (state: unknown): boolean => Progress.safeParse(state).data?.told ?? false;

/** Only a chat is where Eara can go on by itself. */
const messageOf = (
  jobId: string,
  title: string,
  notes: readonly MeetingNote[],
): PersonalMessage => ({
  subject: subjectOf(title),
  text: notesText(title, notes, STARTING),
  emailText: notesText(title, notes, ASK_ME),
  key: keyOf(jobId),
});

const subjectOf = (title: string) => `Your notes from ${title}`;
const keyOf = (jobId: string) => `notes:${jobId}`;

/** Every conversation of that meeting starts with its bot's id. */
const refsOf = (botId: string) => `${botId}:`;

/** The chat as its channel names it to the agent, so a yes there finds this run. */
const conversationRef = ({ channel, ref }: ChatRef) =>
  channel === 'discord' ? `discord:${ref}` : ref;

const toDo = (title: string, notes: readonly MeetingNote[]) =>
  [`In ${title}, I asked you to do this after the meeting:`, ...notes.map(bullet)].join('\n');

function notesText(title: string, notes: readonly MeetingNote[], forMine: string): string {
  const mine = notes.filter(({ canDo }) => canDo).map(bullet);
  const theirs = notes.filter(({ canDo }) => !canDo).map(bullet);
  return [
    `Here's what you asked me to note in ${title}.`,
    mine.length === 0 ? null : [forMine, ...mine].join('\n'),
    theirs.length === 0 ? null : ["I can't do this myself, so it's yours:", ...theirs].join('\n'),
  ]
    .filter((part) => part !== null)
    .join('\n\n');
}

const bullet = ({ request }: MeetingNote) => `- ${request}`;
