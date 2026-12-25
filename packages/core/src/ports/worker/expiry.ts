import type { Scope } from '../../domain/conversation/people.ts';

// What is due to be erased, and what has to be sent before that.

/**
 * A paused or crashed run's saved state holds what it read, so it doesn't outlive its
 * expiry. Across every workspace: the worker runs it on a schedule.
 */
export interface AgentRunExpiry {
  /** Ends every run whose saved state expired before `now`, and clears that state. How many. */
  expireBefore(now: Date): Promise<number>;
}

/** What is due to be erased, across every workspace: ids only. */
export interface ExpiryDirectory {
  /** Workspaces that keep conversations for a limited time. */
  limited(): Promise<{ workspaceId: string; keepDays: number }[]>;
  /** People who left, sent their own data before then, whose data is still there. */
  removedBefore(before: Date): Promise<{ workspaceId: string; personId: string }[]>;
}

/** What people who left were promised and don't have yet: their own data, by email. */
export interface OwedExports {
  /** False once it was sent, or they came back. */
  isOwed(scope: Scope): Promise<boolean>;
  /** The time until the rest of theirs is erased starts here. */
  sent(scope: Scope, at: Date): Promise<void>;
  /** Queues each one still owed again, once a day. */
  queueAgain(now: Date): Promise<void>;
}
