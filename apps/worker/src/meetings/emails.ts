import { writeRecap } from '@eara/agent';
import { newEmail } from '@eara/channels';
import { logError, logInfo } from '@eara/config';
import type {
  AssistantStore,
  EmailSender,
  JobPayload,
  MeetingParticipant,
  RecapWriter,
  Scope,
  TeamStore,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { errorCode } from '../common/errors/code.ts';
import { firstName, listEmail, notedIn, writtenEmail } from './recap.ts';

// What Eara emails after a meeting: its notes, or that it never got in.

interface MeetingEmailDeps {
  read: Pick<MemoryReader, 'matchParticipants' | 'meetingRecap' | 'callTranscript'>;
  team: Pick<TeamStore, 'memberAddresses'>;
  assistants: Pick<AssistantStore, 'get'>;
  recapWriter: RecapWriter;
}

interface FinishedMeeting {
  botId: string;
  threadId: string;
  title: string;
  startedAt: Date;
  participants: readonly MeetingParticipant[];
}

export type MeetingEmails = ReturnType<typeof createMeetingEmails>;

const WHY_MISSED: Record<JobPayload<'meeting_missed'>['reason'], string> = {
  not_let_in:
    'Nobody let me in, so I have no notes from it. Next time, look for my request to join and choose "Admit". If the meeting is still on, send me its link in a chat and I\'ll try again.',
  could_not_join:
    "The meeting didn't let me join, so I have no notes from it. The link may be wrong or out of date, or its settings may only allow people from your company or people who are signed in.",
  no_time_left:
    "Your company has used all its meeting time for today, so I won't be there and there will be no notes from me. There is more after midnight UTC.",
};

export function createMeetingEmails(
  { read, team, assistants, recapWriter }: MeetingEmailDeps,
  { client, address }: { client: EmailSender; address: string },
) {
  const senderFor = async (scope: Scope) => {
    const { name, company } = await assistants.get(scope);
    return { name, company, address };
  };

  /** Read in that person's own scope. Null when nothing came out of it that they may see. */
  async function recapFor(own: Scope, name: string, meeting: FinishedMeeting) {
    const { botId, threadId, title, startedAt, participants } = meeting;
    const noted = notedIn(await read.meetingRecap(own, threadId));
    if (noted === null) return null;
    const lines = (await read.callTranscript(own, threadId))?.lines ?? [];
    const people = participants.map((person) => person.name);
    try {
      const call = { title, startedAt, people, lines };
      const recap = await writeRecap(recapWriter, { call, noted, reader: name });
      if (recap !== null) return writtenEmail(name, title, recap);
      logInfo('recap sent as a list', { botId });
    } catch (error) {
      // The facts are there, so they go out without the writing.
      logError('recap not written', { botId, error: errorCode(error) });
    }
    return listEmail(name, title, noted);
  }

  return {
    /**
     * The notes, to each teammate who was there and whoever brought Eara. They are looked up in
     * each person's own scope, so nobody reads what they couldn't ask about.
     */
    recap: async (scope: Scope, meeting: FinishedMeeting): Promise<number> => {
      const matched = await read.matchParticipants(scope, meeting.participants);
      const wereThere = new Set([scope.personId, ...matched]);
      const eara = await senderFor(scope);
      const members = await team.memberAddresses(scope);
      const recaps = await Promise.all(
        members
          .filter(({ personId }) => wereThere.has(personId))
          .map(async ({ personId, name, email }) => {
            const own = { workspaceId: scope.workspaceId, personId };
            return { personId, to: email, recap: await recapFor(own, name, meeting) };
          }),
      );
      let sent = 0;
      for (const { personId, to, recap } of recaps) {
        if (recap === null) continue;
        const idempotencyKey = `recap:${meeting.botId}:${personId}`;
        await client.send(newEmail(eara, { ...recap, to, idempotencyKey }));
        sent += 1;
      }
      return sent;
    },

    /** To whoever asked Eara to a meeting it never got into. */
    missed: async ({ botId, scope, title, reason }: JobPayload<'meeting_missed'>) => {
      const members = await team.memberAddresses(scope);
      const asker = members.find(({ personId }) => personId === scope.personId);
      if (asker === undefined) return;
      await client.send(
        newEmail(await senderFor(scope), {
          to: asker.email,
          subject:
            reason === 'no_time_left' ? `I can't join ${title}` : `I couldn't get into ${title}`,
          text: `Hi ${firstName(asker.name)},\n\n${WHY_MISSED[reason]}`,
          idempotencyKey: `missed:${botId}`,
        }),
      );
    },
  };
}
