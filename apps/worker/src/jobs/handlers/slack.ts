import type { Answering } from '@eara/agent';
import {
  createInterviewStore,
  createSlackAssistant,
  type SlackApi,
  welcomeToSlack,
} from '@eara/channels';
import { logInfo } from '@eara/config';
import type { AgentLog, AssistantStore, MemberDirectory, Scope, SlackDirectory } from '@eara/core';
import type { ChatDeps, JobHandler } from '../../common/types/jobs.ts';
import { chatAnswering, runChatJob } from '../chat.ts';
import { alreadySent, SENDS_NOTHING } from '../delivery.ts';
import type { ReplySent } from '../types/delivery.ts';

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
  const assistantFor = (jobId: string, sent: ReplySent) =>
    createSlackAssistant({
      slack: slack.api,
      installs: slack.installs,
      connections: deps.connections,
      members: deps.members,
      link: deps.write.linkChannel,
      buffer: deps.write.bufferMessage,
      ...chatAnswering(answering, 'slack', jobId),
      sent,
    });
  return {
    handler: {
      run: async (job, progress) => {
        const outcome = await runChatJob(log, job, progress, (run) =>
          assistantFor(job.id, run.sent).handle(job.payload, run.progress, run.save),
        );
        logInfo('slack message', { jobId: job.id, outcome: outcome ?? 'resumed' });
      },
      giveUp: async (job) => {
        if (!alreadySent(job)) await assistantFor(job.id, SENDS_NOTHING).apologize(job.payload);
      },
    },
    // Finding who reacted asks and sends nothing.
    memberOf: assistantFor('none', SENDS_NOTHING).reactor,
  };
}

/** The first message to whoever added Eara to their Slack. */
export function slackWelcomeHandler(
  slack: { api: SlackApi; installs: SlackDirectory },
  assistants: AssistantStore,
): JobHandler<'slack_welcome'> {
  const deps = {
    slack: slack.api,
    installs: slack.installs,
    interview: createInterviewStore(assistants),
  };
  return {
    run: async (job) => {
      logInfo('slack welcome', { jobId: job.id, outcome: await welcomeToSlack(deps, job.payload) });
    },
  };
}
