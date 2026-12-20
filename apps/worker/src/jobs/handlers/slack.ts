import type { Answering } from '@eara/agent';
import { createSlackAssistant, type SlackApi } from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentLog, MemberDirectory, Scope, SlackDirectory } from '@eara/core';
import type { ChatDeps, JobHandler } from '../../common/types/jobs.ts';
import { chatAnswering, runChatJob } from '../chat.ts';
import type { ReplySent } from '../delivery.ts';

/**
 * A message in a Slack: remembered, then answered when it was asked. Also says who a
 * Slack user is, for their reactions to replies.
 */
export function slackMessageHandler(
  slack: { api: SlackApi; installs: SlackDirectory },
  deps: ChatDeps & { members: MemberDirectory },
  answering: Answering,
  log: AgentLog,
): {
  handler: JobHandler<'slack_message'>;
  memberOf: (teamId: string, user: string) => Promise<Scope | null>;
} {
  const assistantSending = (sent: ReplySent) =>
    createSlackAssistant({
      slack: slack.api,
      installs: slack.installs,
      connections: deps.connections,
      members: deps.members,
      link: deps.write.linkChannel,
      buffer: deps.write.bufferMessage,
      ...chatAnswering(answering, 'slack'),
      sent,
    });
  return {
    handler: {
      run: async (job, progress) => {
        const outcome = await runChatJob(log, job, progress, (run) =>
          assistantSending(run.sent).handle(job.payload, run.progress, run.save),
        );
        logInfo('slack message', { jobId: job.id, outcome: outcome ?? 'resumed' });
      },
    },
    // Finding who reacted sends nothing.
    memberOf: assistantSending(async () => {}).reactor,
  };
}
