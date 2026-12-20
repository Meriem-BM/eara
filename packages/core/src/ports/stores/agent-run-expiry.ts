// A paused or crashed run's saved state holds what it read, so it doesn't outlive its
// expiry. Across every workspace: the worker runs it on a schedule.

export interface AgentRunExpiry {
  /** Ends every run whose saved state expired before `now`, and clears that state. How many. */
  expireBefore(now: Date): Promise<number>;
}
