// How Eara is doing, for the alerts.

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
  /** Agent runs that ended in the last hour. */
  answers: number;
  /** Of those, the ones that failed. */
  failedAnswers: number;
  /** Of those, the ones that took more than 30 seconds. */
  slowAnswers: number;
  /** Replies of the last day that got a 👎. */
  unhelpful: number;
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
