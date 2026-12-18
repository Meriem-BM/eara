import { type Answering, answerQuestion, replyToMessage } from '@eara/agent';
import { createSlackAssistant, type SlackApi } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { ClaimedJob, Scope, SlackDirectory } from '@eara/core';
import { z } from 'zod';
import type { JobHandler, MailboxDeps } from '../../common/types/jobs.ts';

/** A message in a Slack: remembered, then answered when it was asked. */
export function slackMessageHandler(
  slack: { api: SlackApi; installs: SlackDirectory },
  deps: Pick<MailboxDeps, 'write' | 'members' | 'connections'>,
  answering: Answering,
): JobHandler<'slack_message'> {
  const ask = (scope: Scope, question: string, channelRef: string) => ({
    scope,
    surface: 'chat' as const,
    origin: 'slack' as const,
    channelRef,
    question,
  });
  const assistant = createSlackAssistant({
    slack: slack.api,
    installs: slack.installs,
    connections: deps.connections,
    members: deps.members,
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
      logInfo('slack message', { jobId: job.id, outcome });
    },
  };
}

const Progress = z.object({ remembered: z.boolean() });

/** How far an earlier run got. */
const progressOf = (job: ClaimedJob) => Progress.safeParse(job.state).data ?? { remembered: false };
