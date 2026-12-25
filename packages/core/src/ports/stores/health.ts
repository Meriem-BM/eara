/** How Eara is doing across every company: times and totals, never whose. */
export interface Health {
  /** When the oldest unfinished job was queued. Null when none is. */
  oldestJob: Date | null;
  /** When the oldest message not yet in memory arrived. Null when none waits. */
  oldestMessage: Date | null;
  /** Model calls that ever failed, after their retries: compare two readings. */
  modelFailures: number;
  /** In dollars, since midnight UTC. */
  costToday: number;
  /** Today's calls to a model without a known price: not in the cost. */
  unpricedToday: number;
}

/** Jobs of one kind that failed for good with the same error code. */
export interface FailedJobs {
  kind: string;
  error: string;
  count: number;
}

export interface HealthStore {
  read(now: Date): Promise<Health>;
  /** Those that failed after `since`, up to and including `until`. */
  failedJobs(since: Date, until: Date): Promise<FailedJobs[]>;
}

/**
 * Adds up what models are asked, by day, task and model. Never waited for, and never fails
 * the call.
 */
export interface ModelUsage {
  recordModelCall(call: { task: string; model: string; costUsd?: number }): void;
  recordModelFailure(call: { task: string; model: string }): void;
}
