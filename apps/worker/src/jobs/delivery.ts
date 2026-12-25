import { type AgentLog, type Answer, type OpenJob, Scope } from '@eara/core';
import { z } from 'zod';
import type { JobProgress } from '../common/types/jobs.ts';

/** What a channel calls once an answer is out: `ref` is the message it went out as. */
export type ReplySent = (scope: Scope, answer: Answer, ref: string | null) => Promise<void>;

/** One chat job's sending: a retry never sends again what already went out. */
export interface Delivery {
  /** The job's progress, keeping what the delivery saved alongside the channel's own. */
  progress: JobProgress;
  sent: ReplySent;
  /** True when this job's answer already went out: its run is told now, and that's all. */
  resume(): Promise<boolean>;
}

const State = z.record(z.string(), z.unknown());
const Delivered = z.object({
  delivered: z.object({ scope: Scope, runId: z.uuid(), ref: z.string().min(1) }),
});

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
  return {
    progress: tracked,
    sent: async (scope, answer, ref) => {
      if (answer.runId === undefined || ref === null) return;
      await tracked.save({ delivered: { scope, runId: answer.runId, ref } }, scope.workspaceId);
      await log.recordReply(scope, answer.runId, ref);
    },
    resume: async () => {
      const done = Delivered.safeParse(state).data?.delivered;
      if (done === undefined) return false;
      await log.recordReply(done.scope, done.runId, done.ref);
      return true;
    },
  };
}
