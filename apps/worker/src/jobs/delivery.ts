import type { AgentLog, OpenJob } from '@eara/core';
import type { JobProgress } from '../common/types/jobs.ts';
import { Delivered, type Sent, State } from './schemas/delivery.ts';
import type { Delivery, ReplySent } from './types/delivery.ts';

/** For what answers nothing: an apology, or finding who reacted. */
export const SENDS_NOTHING: ReplySent = async () => {};

/** Whether an earlier try already sent the answer: then there is nothing to be sorry for. */
export const alreadySent = (job: OpenJob): boolean => Delivered.safeParse(job.state).success;

/**
 * The answer is marked sent before its run learns the message, so a failure in between
 * retries only that, never the sending.
 */
export function trackDelivery(log: AgentLog, job: OpenJob, progress: JobProgress): Delivery {
  let state = State.safeParse(job.state).data ?? {};
  const tracked: JobProgress = {
    save: async (next, workspaceId) => {
      state = { ...state, ...(State.safeParse(next).data ?? {}) };
      await progress.save(state, workspaceId);
    },
  };
  const record = async ({ scope, runId, ref }: Sent) => {
    if (runId !== null && ref !== null) await log.recordReply(scope, runId, ref);
  };

  return {
    progress: tracked,
    sent: async (scope, { runId = null }, ref) => {
      const delivered = { scope, runId, ref };
      await tracked.save({ delivered }, scope.workspaceId);
      await record(delivered);
    },
    resume: async () => {
      const done = Delivered.safeParse(state).data?.delivered;
      if (done === undefined) return false;
      await record(done);
      return true;
    },
  };
}
