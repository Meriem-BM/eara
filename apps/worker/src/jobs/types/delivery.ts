import type { Answer, Scope } from '@eara/core';
import type { JobProgress } from '../../common/types/jobs.ts';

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
