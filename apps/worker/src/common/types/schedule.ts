import type { RecallClient, VoiceConfig } from '@eara/channels';
import type {
  AgentOperations,
  AgentRunExpiry,
  AssistantStore,
  Clock,
  ExpiryDirectory,
  InboundQueue,
  JobQueue,
  JobStore,
  MeetingBotStore,
  MeetingInviteDirectory,
  OperationReconcile,
  OwedExports,
  Scope,
} from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import type { JobEngine } from '../../jobs/types/engine.ts';
import type { BriefingQueueDeps } from './briefing.ts';

// What each timer works with.

export interface Loop {
  name: string;
  /** The wait between two passes. */
  everyMs: number;
  /** True to go straight on to the next pass. */
  pass(): Promise<boolean>;
}

/** Erasing what is due: what that is, and how. */
export interface ExpiryDeps {
  directory: ExpiryDirectory;
  write: Pick<MemoryWriter, 'expireConversations' | 'eraseRemovedMember'>;
  /** Sent before anything of someone who left is erased. */
  exports: Pick<OwedExports, 'queueAgain'>;
  clock: Clock;
}

export interface ScheduleDeps {
  inbox: InboxDeps;
  /** Null when Telegram, where briefings go, isn't set up. */
  briefings: BriefingQueueDeps | null;
  /** Null when meetings aren't set up. */
  booking: BookingDeps | null;
  /** Where old jobs are kept: the jobs table, and DBOS's record of their runs. */
  oldJobs: ReadonlyArray<Pick<JobStore, 'prune'>>;
  /** Jobs that keep taking the worker down. */
  crashedJobs: Pick<JobEngine, 'endCrashed'>;
  /** Changes whose outcome nobody knows. */
  operations: ReconcileDeps;
  /** Agent runs whose saved state outlived its expiry. */
  savedRuns: AgentRunExpiry;
  /** Conversations past their company's limit, and people who left. */
  expiry: ExpiryDeps;
  /** Looks for trouble, and tells whoever runs Eara. */
  alerts: () => Promise<void>;
  clock: Clock;
}

// ---- inbox ---------------------------------------------------------------

export interface InboxDeps {
  queue: InboundQueue;
  write: MemoryWriter;
  clock: Clock;
  /** A thread is ready once it has been quiet this long, or this many messages wait. */
  limits: { quietMs: number; maxBatch: number };
}

export interface DrainResult {
  threads: number;
  processed: number;
  failed: number;
}

// ---- meeting bots --------------------------------------------------------

export interface UpcomingMeeting {
  start: Date;
  title: string;
  link: string;
}

/** One invitation, and its meetings that need a bot now. */
export interface Booking {
  inviteId: string;
  /** Who invited the assistant: everything is done in their name. */
  scope: Scope;
  meetings: UpcomingMeeting[];
  now: Date;
}

export interface Bookings {
  booked: number;
  removed: number;
}

export interface BookingDeps extends VoiceConfig {
  invites: MeetingInviteDirectory;
  bots: MeetingBotStore;
  assistants: AssistantStore;
  recall: RecallClient;
  /** Where the email to an inviter whose meeting gets no bot is queued. */
  jobs: Pick<JobQueue, 'enqueue'>;
  /** Bookings turned down since the worker started: not tried again and again. */
  refused: Set<string>;
  clock: Clock;
}

// ---- operations ----------------------------------------------------------

/** What a tool made under a key, as the receipt to keep. Null when nothing was made. */
export type FindByKey = (scope: Scope, key: string) => Promise<{ receipt: unknown } | null>;

export interface ReconcileDeps {
  reconcile: OperationReconcile;
  operations: Pick<AgentOperations, 'settle'>;
  /** A lookup for each tool that can tell. One without is left as it is. */
  finders: Readonly<Record<string, FindByKey>>;
  clock: Clock;
}
