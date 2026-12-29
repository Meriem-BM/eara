import type { Answering } from '@eara/agent';
import { createDiscordAssistant, createInterviewStore, type DiscordClient } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentLog, AssistantStore, Clock } from '@eara/core';
import type { ChatDeps, JobHandler } from '../../common/types/jobs.ts';
import { chatAnswering, runChatJob } from '../chat.ts';
import { alreadySent, SENDS_NOTHING } from '../delivery.ts';
import type { ReplySent } from '../types/delivery.ts';

/** A message in Discord: a link code, or remembered and answered when asked. */
export function discordMessageHandler(
  discord: { client: DiscordClient; linkSecret: string },
  deps: ChatDeps & { assistants: AssistantStore; clock: Clock },
  answering: Answering,
  log: AgentLog,
): JobHandler<'discord_message'> {
  const assistantFor = (jobId: string, sent: ReplySent) =>
    createDiscordAssistant({
      discord: discord.client,
      linkSecret: discord.linkSecret,
      clock: deps.clock,
      connections: deps.connections,
      link: deps.write.linkChannel,
      interview: createInterviewStore(deps.assistants),
      buffer: deps.write.bufferMessage,
      ...chatAnswering(answering, 'discord', jobId),
      sent,
    });
  return {
    run: async (job, progress) => {
      const outcome = await runChatJob(log, job, progress, (run) =>
        assistantFor(job.id, run.sent).handle(job.payload, run.progress, run.save),
      );
      logInfo('discord message', { jobId: job.id, outcome: outcome ?? 'resumed' });
    },
    giveUp: async (job) => {
      if (!alreadySent(job)) await assistantFor(job.id, SENDS_NOTHING).apologize(job.payload);
    },
  };
}
