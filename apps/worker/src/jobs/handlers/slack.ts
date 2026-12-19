import { type Answering, answerQuestion, replyToMessage } from '@eara/agent';
import { createSlackAssistant, type SlackApi } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { ChatContext, ClaimedJob, Scope, SlackDirectory } from '@eara/core';
import { z } from 'zod';
import type { JobHandler, MailboxDeps } from '../../common/types/jobs.ts';
import type { ReplySent } from '../reply-log.ts';

/**
 * A message in a Slack: remembered, then answered when it was asked. Also says who a
 * Slack user is, for their reactions to replies.
 */
export function slackMessageHandler(
  slack: { api: SlackApi; installs: SlackDirectory },
  deps: Pick<MailboxDeps, 'write' | 'members' | 'connections'>,
  answering: Answering,
  sent: ReplySent,
): {
  handler: JobHandler<'slack_message'>;
  memberOf: (teamId: string, user: string) => Promise<Scope | null>;
} {
  const ask = (scope: Scope, question: string, context: ChatContext) => ({
    scope,
    surface: 'chat' as const,
    origin: 'slack' as const,
    question,
    ...context,
  });
  const assistant = createSlackAssistant({
    slack: slack.api,
    installs: slack.installs,
    connections: deps.connections,
    members: deps.members,
    link: deps.write.linkChannel,
    buffer: deps.write.bufferMessage,
    answer: (scope, question, context) => answerQuestion(answering, ask(scope, question, context)),
    // Without the agent, nothing can tell a note from a question: every message is one.
    reply: (scope, message, context) =>
      answering.agent === null
        ? answerQuestion(answering, ask(scope, message, context))
        : replyToMessage(answering, ask(scope, message, context)),
    sent,
  });
  return {
    handler: {
      run: async (job, progress) => {
        const outcome = await assistant.handle(job.payload, progressOf(job), progress.save);
        logInfo('slack message', { jobId: job.id, outcome });
      },
    },
    memberOf: assistant.reactor,
  };
}

const Progress = z.object({ remembered: z.boolean() });

/** How far an earlier run got. */
const progressOf = (job: ClaimedJob) => Progress.safeParse(job.state).data ?? { remembered: false };
