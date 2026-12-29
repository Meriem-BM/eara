import { type Answering, answerQuestion, type MeetingNote, notesIn } from '@eara/agent';
import { formatAnswer } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentOperations, ChatRef, Clock, JobQueue, TeamStore } from '@eara/core';
import { z } from 'zod';
import type { JobHandler } from '../../common/types/jobs.ts';
import { orLimitReached } from '../limits.ts';
import type { Personal } from '../personal.ts';
import type { Tell } from '../tell.ts';

// What people asked Eara to note in a meeting, once it is over. Each person hears only of their
// own notes, privately.

type Notes = Pick<AgentOperations, 'appliedIn'>;

/** One job for each member with notes, so one that fails doesn't hold up the others. */
export function meetingNotesHandler(deps: {
  team: Pick<TeamStore, 'memberAddresses'>;
  operations: Notes;
  jobs: JobQueue;
  clock: Clock;
}): JobHandler<'meeting_notes'> {
  return {
    run: async (job) => {
      const { botId, scope, title } = job.payload;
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
  /**
   * Can change nothing without a yes. A name can be faked in a meeting, so a note alone is never
   * enough.
   */
  answering: Answering;
}

const Progress = z.object({ told: z.boolean() });

/** Sends someone their notes, then starts on those Eara can do, in the same chat. */
export function personalNotesHandler(deps: PersonalNotesDeps): JobHandler<'personal_notes'> {
  return {
    run: async (job, progress) => {
      const { botId, scope, title } = job.payload;
      const notes = await notesIn(deps.operations, scope, refsOf(botId));
      if (notes.length === 0) return;

      const chat = await deps.team.privateChat(scope);
      const told = Progress.safeParse(job.state).data?.told ?? false;
      if (!told) {
        const text = notesText(title, notes, chat !== null);
        const message = { subject: `Your notes from ${title}`, text, key: `notes:${job.id}` };
        const sent = await deps.personal.send(scope, message);
        await progress.save({ told: true }, scope.workspaceId);
        logInfo('notes sent', { jobId: job.id, notes: notes.length, sent: sent ?? 'nowhere' });
        if (sent !== 'chat') return;
      }

      const doable = notes.filter(({ canDo }) => canDo);
      if (chat === null || doable.length === 0) return;
      const answer = await orLimitReached(
        answerQuestion(deps.answering, {
          scope,
          surface: 'chat',
          origin: chat.channel,
          channelRef: conversationRef(chat),
          question: toDo(title, doable),
          place: { kind: 'direct', name: null },
          requestKey: `job:${job.id}`,
        }),
      );
      await deps.tell(chat, formatAnswer(answer, chat.channel));
    },
  };
}

/** Every conversation of that meeting starts with its bot's id. */
const refsOf = (botId: string) => `${botId}:`;

/** The chat as its channel names it to the agent, so a yes there finds this run. */
const conversationRef = ({ channel, ref }: ChatRef) =>
  channel === 'discord' ? `discord:${ref}` : ref;

const toDo = (title: string, notes: readonly MeetingNote[]) =>
  [`In ${title}, I asked you to do this after the meeting:`, ...notes.map(bullet)].join('\n');

function notesText(title: string, notes: readonly MeetingNote[], inChat: boolean): string {
  const mine = notes.filter(({ canDo }) => canDo).map(bullet);
  const theirs = notes.filter(({ canDo }) => !canDo).map(bullet);
  const starting = inChat
    ? "I'm starting on this now:"
    : 'I can do this for you. Link a chat on the Channels page, then ask me there:';
  return [
    `Here's what you asked me to note in ${title}.`,
    mine.length === 0 ? null : [starting, ...mine].join('\n'),
    theirs.length === 0 ? null : ["I can't do this myself, so it's yours:", ...theirs].join('\n'),
  ]
    .filter((part) => part !== null)
    .join('\n\n');
}

const bullet = ({ request }: MeetingNote) => `- ${request}`;
