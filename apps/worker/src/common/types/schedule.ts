import type { AgentRunExpiry, Clock, JobStore } from '@eara/core';
import type { BriefingQueueDeps } from './briefing.ts';
import type { InboxDeps } from './inbox.ts';
import type { BookingDeps } from './meetings.ts';
import type { ReconcileDeps } from './operations.ts';

export interface Loop {
  name: string;
  /** The wait between two passes. */
  everyMs: number;
  /** True to go straight on to the next pass. */
  pass(): Promise<boolean>;
}

export interface ScheduleDeps {
  inbox: InboxDeps;
  /** Null when Telegram, where briefings go, isn't set up. */
  briefings: BriefingQueueDeps | null;
  /** Null when meetings aren't set up. */
  booking: BookingDeps | null;
  jobs: Pick<JobStore, 'prune'>;
  /** Changes whose outcome nobody knows; null without an agent. */
  operations: ReconcileDeps | null;
  /** Agent runs whose saved state outlived its expiry. */
  savedRuns: AgentRunExpiry;
  clock: Clock;
}
