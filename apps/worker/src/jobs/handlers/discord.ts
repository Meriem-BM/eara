import type { Answering } from '@eara/agent';
import { createDiscordAssistant, type DiscordClient } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentLog, Clock } from '@eara/core';
import type { ChatDeps, JobHandler } from '../../common/types/jobs.ts';
import { chatAnswering, runChatJob } from '../chat.ts';

/** A message in Discord: a link code, or remembered and answered when asked. */
export function discordMessageHandler(
  discord: { client: DiscordClient; linkSecret: string },
  deps: ChatDeps & { clock: Clock },
  answering: Answering,
  log: AgentLog,
): JobHandler<'discord_message'> {
  const answers = chatAnswering(answering, 'discord');
  return {
    run: async (job, progress) => {
      const outcome = await runChatJob(log, job, progress, (run) =>
        createDiscordAssistant({
          discord: discord.client,
          linkSecret: discord.linkSecret,
          clock: deps.clock,
          connections: deps.connections,
          link: deps.write.linkChannel,
          buffer: deps.write.bufferMessage,
          ...answers,
          sent: run.sent,
        }).handle(job.payload, run.progress, run.save),
      );
      logInfo('discord message', { jobId: job.id, outcome: outcome ?? 'resumed' });
    },
  };
}
