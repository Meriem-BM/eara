import { type Answering, answerQuestion, replyToMessage } from '@eara/agent';
import { createDiscordAssistant, type DiscordClient } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentLog, ChatContext, ClaimedJob, Clock, Scope } from '@eara/core';
import { z } from 'zod';
import type { JobHandler, MailboxDeps } from '../../common/types/jobs.ts';
import { type ReplySent, trackDelivery } from '../delivery.ts';

/** A message in Discord: a link code, or remembered and answered when asked. */
export function discordMessageHandler(
  discord: { client: DiscordClient; linkSecret: string },
  deps: Pick<MailboxDeps, 'write' | 'connections'> & { clock: Clock },
  answering: Answering,
  log: AgentLog,
): JobHandler<'discord_message'> {
  const ask = (scope: Scope, question: string, context: ChatContext) => ({
    scope,
    surface: 'chat' as const,
    origin: 'discord' as const,
    question,
    ...context,
  });
  // Built for each job: what it sends is tracked with that job's progress.
  const assistantSending = (sent: ReplySent) =>
    createDiscordAssistant({
      discord: discord.client,
      linkSecret: discord.linkSecret,
      clock: deps.clock,
      connections: deps.connections,
      link: deps.write.linkChannel,
      buffer: deps.write.bufferMessage,
      answer: (scope, question, context) =>
        answerQuestion(answering, ask(scope, question, context)),
      // Without the agent, nothing can tell a note from a question: every message is one.
      reply: (scope, message, context) =>
        answering.agent === null
          ? answerQuestion(answering, ask(scope, message, context))
          : replyToMessage(answering, ask(scope, message, context)),
      sent,
    });
  return {
    run: async (job, progress) => {
      const delivery = trackDelivery(log, job, progress);
      if (await delivery.resume()) return;
      const assistant = assistantSending(delivery.sent);
      const outcome = await assistant.handle(job.payload, progressOf(job), delivery.progress.save);
      logInfo('discord message', { jobId: job.id, outcome });
    },
  };
}

const Progress = z.object({ remembered: z.boolean() });

/** How far an earlier run got. */
const progressOf = (job: ClaimedJob) => Progress.safeParse(job.state).data ?? { remembered: false };
