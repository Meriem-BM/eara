import { newEmail } from '@eara/channels';
import type {
  AssistantStore,
  EmailSender,
  JobPayload,
  MeetingParticipant,
  MeetingRecap,
  Scope,
  TeamStore,
} from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import { said, section } from '../briefing/text/lines.ts';
import { dateText } from '../common/utils/time.ts';

// What Eara emails after a meeting: its notes, or that it never got in.

export interface MeetingEmailDeps {
  read: Pick<MemoryReader, 'matchParticipants' | 'meetingRecap'>;
  team: Pick<TeamStore, 'memberAddresses'>;
  assistants: Pick<AssistantStore, 'get'>;
}

interface FinishedMeeting {
  botId: string;
  threadId: string;
  title: string;
  participants: readonly MeetingParticipant[];
}

export type MeetingEmails = ReturnType<typeof createMeetingEmails>;

export function createMeetingEmails(
  { read, team, assistants }: MeetingEmailDeps,
  { client, address }: { client: EmailSender; address: string },
) {
  const senderFor = async (scope: Scope) => {
    const { name, company } = await assistants.get(scope);
    return { name, company, address };
  };

  return {
    /**
     * The notes, to each teammate who was there and whoever brought Eara. They are looked up in
     * each person's own scope, so nobody reads what they couldn't ask about.
     */
    recap: async (scope: Scope, meeting: FinishedMeeting): Promise<number> => {
      const { botId, threadId, title, participants } = meeting;
      const matched = await read.matchParticipants(scope, participants);
      const wereThere = new Set([scope.personId, ...matched]);
      const eara = await senderFor(scope);
      let sent = 0;
      for (const { personId, name, email } of await team.memberAddresses(scope)) {
        if (!wereThere.has(personId)) continue;
        const own = { workspaceId: scope.workspaceId, personId };
        const text = recapText(name, title, await read.meetingRecap(own, threadId));
        if (text === null) continue;
        const idempotencyKey = `recap:${botId}:${personId}`;
        await client.send(
          newEmail(eara, { to: email, subject: `Notes from ${title}`, text, idempotencyKey }),
        );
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

const WHY_MISSED: Record<JobPayload<'meeting_missed'>['reason'], string> = {
  not_let_in:
    'Nobody let me in, so I have no notes from it. Next time, look for my request to join and choose "Admit". If the meeting is still on, send me its link in a chat and I\'ll try again.',
  could_not_join:
    "The meeting didn't let me join, so I have no notes from it. The link may be wrong or out of date, or its settings may only allow people from your company or people who are signed in.",
  no_time_left:
    "Your company has used all its meeting time for today, so I won't be there and there will be no notes from me. There is more after midnight UTC.",
};

/** Null when nothing worth a note came out of it. */
function recapText(name: string, title: string, recap: MeetingRecap): string | null {
  const sections = [
    section('Decided', recap.decisions.map(said)),
    section(
      'Promised',
      recap.promises.map((promise) => {
        const { dueDate } = promise.attrs;
        if (!dueDate) return said(promise);
        return `${said(promise)} (due ${dateText(dueDate, { month: 'long', day: 'numeric' })})`;
      }),
    ),
    section(
      'Changed',
      recap.changes.map(({ before, after }) => `${said(after)} (before: ${said(before)})`),
    ),
  ].filter((part) => part !== null);
  if (sections.length === 0) return null;

  return [
    `Hi ${firstName(name)}, here's what I noted in ${title}.`,
    ...sections,
    "Did I get something wrong? Tell me in a chat and I'll put it right.",
  ].join('\n\n');
}

const firstName = (name: string) => name.split(' ')[0] ?? name;
