import { type Answering, answerQuestion, replyToMessage } from '@eara/agent';
import { createDiscordAssistant, type DiscordClient } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { ClaimedJob, Clock, Scope } from '@eara/core';
import { z } from 'zod';
import type { JobHandler, MailboxDeps } from '../../common/types/jobs.ts';

/** A message in Discord: a link code, or remembered and answered when asked. */
export function discordMessageHandler(
  discord: { client: DiscordClient; linkSecret: string },
  deps: Pick<MailboxDeps, 'write' | 'connections'> & { clock: Clock },
  answering: Answering,
): JobHandler<'discord_message'> {
  const ask = (scope: Scope, question: string, channelRef: string) => ({
    scope,
    surface: 'chat' as const,
    origin: 'discord' as const,
    channelRef,
    question,
  });
  const assistant = createDiscordAssistant({
    discord: discord.client,
    linkSecret: discord.linkSecret,
    clock: deps.clock,
    connections: deps.connections,
    link: deps.write.linkChannel,
    buffer: deps.write.bufferMessage,
    answer: (scope, question, ref) => answerQuestion(answering, ask(scope, question, ref)),
    // Without the agent, nothing can tell a note from a question: every message is one.
    reply: (scope, message, ref) =>
      answering.agent === null
        ? answerQuestion(answering, ask(scope, message, ref))
        : replyToMessage(answering, ask(scope, message, ref)),
  });
  return {
    run: async (job, progress) => {
      const outcome = await assistant.handle(job.payload, progressOf(job), progress.save);
      logInfo('discord message', { jobId: job.id, outcome });
    },
  };
}

const Progress = z.object({ remembered: z.boolean() });

/** How far an earlier run got. */
const progressOf = (job: ClaimedJob) => Progress.safeParse(job.state).data ?? { remembered: false };
