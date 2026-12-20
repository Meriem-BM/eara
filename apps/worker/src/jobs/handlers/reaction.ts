import { logInfo } from '@eara/config';
import type { AgentLog, ConnectionDirectory, ReplyReactionJob, Scope, Telemetry } from '@eara/core';
import type { JobHandler } from '../../common/types/jobs.ts';

export interface ReactionDeps {
  connections: ConnectionDirectory;
  /** Who a Slack user is in the company with that team; null when Slack isn't set up. */
  slackMember: ((teamId: string, user: string) => Promise<Scope | null>) | null;
  agentLog: AgentLog;
  /** Reactions only feed Langfuse: without it, they are dropped. */
  telemetry: Telemetry | null;
}

/**
 * A 👍 or 👎 on a reply goes on its run's trace. The run is looked up as whoever reacted,
 * so it is found only when they are the one it answered.
 */
export function replyReactionHandler(deps: ReactionDeps): JobHandler<'reply_reaction'> {
  return {
    run: async (job) => {
      if (deps.telemetry === null) return;
      const scope = await reactorOf(deps, job.payload);
      const runId = scope === null ? null : await deps.agentLog.runForReply(scope, job.payload.ref);
      if (runId !== null) deps.telemetry.recordFeedback({ runId, helpful: job.payload.helpful });
      logInfo('reply reaction', { jobId: job.id, rated: runId !== null });
    },
  };
}

async function reactorOf(deps: ReactionDeps, reaction: ReplyReactionJob): Promise<Scope | null> {
  if (reaction.channel === 'slack') {
    return deps.slackMember === null ? null : deps.slackMember(reaction.teamId, reaction.user);
  }
  // A private chat or a direct message: whoever reacted is the one who linked it.
  const ref = reaction.channel === 'telegram' ? reaction.chatId : reaction.channelId;
  const connection = await deps.connections.findConnection(reaction.channel, ref);
  return connection === null
    ? null
    : { workspaceId: connection.workspaceId, personId: connection.ownerId };
}
