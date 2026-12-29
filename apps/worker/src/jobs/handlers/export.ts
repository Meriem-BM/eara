import { newEmail } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentLog, AssistantStore, Clock, OwedExports } from '@eara/core';
import type { MemoryReader } from '@eara/memory';
import type { HandlerDeps, JobHandler } from '../../common/types/jobs.ts';
import { ERASE_REMOVED_AFTER_DAYS } from '../../schedule/expiry.ts';
import type { Tell } from '../tell.ts';
import { exportText } from './export-text.ts';

interface ExportDeps {
  read: Pick<MemoryReader, 'personalExport'>;
  assistants: Pick<AssistantStore, 'get'>;
  agentLog: Pick<AgentLog, 'allTurns'>;
  owedExports: Pick<OwedExports, 'isOwed' | 'sent'>;
  clock: Clock;
}

const NOT_SENT =
  "I'm sorry, I couldn't email you your data just now. Could you ask me again a bit later?";

const ASKED =
  "Here's your data, as you asked. The file has what only you can see, what you said to others, and what you asked me.";

/** Emails someone their own data. It is read as they see it, so it holds nothing more. */
export function exportHandler(
  { read, assistants, agentLog, owedExports, clock }: ExportDeps,
  email: NonNullable<HandlerDeps['email']>,
  tell: Tell,
): JobHandler<'personal_export'> {
  return {
    run: async (job) => {
      const { scope, email: to, removed } = job.payload;
      // Sent by another job, or they came back.
      if (removed && !(await owedExports.isOwed(scope))) return;
      const { name, company } = await assistants.get(scope);
      const mine = await read.personalExport(scope);
      const asked = await agentLog.allTurns(scope);
      const sent = await email.client.send(
        newEmail(
          { name, company, address: email.address },
          {
            to,
            subject: `Your data from ${company}`,
            text: removed ? farewell(company) : ASKED,
            attachments: [{ filename: 'your-data.txt', content: exportText(company, mine, asked) }],
            idempotencyKey: `export:${job.id}`,
          },
        ),
      );
      if (removed) await owedExports.sent(scope, clock.now());
      logInfo('personal export', { jobId: job.id, removed, sent });
    },
    giveUp: async ({ payload: { askedIn, email: to, removed } }) => {
      if (askedIn !== null) await tell(askedIn, removed ? notSentTo(to) : NOT_SENT);
    },
  };
}

const notSentTo = (address: string) =>
  `I couldn't email ${address} their data yet. I'll try again every day, and I won't erase anything of theirs until it's sent.`;

const farewell = (company: string) =>
  `You no longer have access to ${company} here, so I'm sending you what is yours: what only you could see, what you said to others, and what you asked me.\n\nKeep the file if you want it. In ${ERASE_REMOVED_AFTER_DAYS} days I erase what only you could see. What the team shared stays with ${company}.`;
