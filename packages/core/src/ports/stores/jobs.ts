import type { JobKind } from '../../contracts/jobs.ts';

export interface NewJob {
  kind: JobKind;
  /** The source event: a second job for the same one is dropped. */
  dedupeKey: string;
  /** Null when the workspace isn't known yet (an email before it's read). */
  workspaceId: string | null;
  payload: unknown;
}

/** Where webhooks hand work on. */
export interface JobQueue {
  enqueue(job: NewJob, now: Date): Promise<'queued' | 'duplicate'>;
}

export interface ClaimedJob {
  id: string;
  kind: JobKind;
  /** Parsed by the job's handler. */
  payload: unknown;
  /** How far an earlier run got; {} at first. */
  state: unknown;
  /** This run included. */
  attempts: number;
}

/** The worker's side: claim, record progress, settle. */
export interface JobStore {
  /** Due jobs of these kinds, and running ones whose lease ran out, each to one worker. */
  claim(
    kinds: readonly JobKind[],
    now: Date,
    limit: number,
    leaseMs: number,
  ): Promise<ClaimedJob[]>;
  saveState(id: string, workspaceId: string | null, state: unknown, now: Date): Promise<void>;
  /** Clears what the job carried. */
  complete(id: string, now: Date): Promise<void>;
  retry(id: string, runAfter: Date, errorCode: string, now: Date): Promise<void>;
  /** Gives up; clears what the job carried. */
  fail(id: string, errorCode: string, now: Date): Promise<void>;
  /** Removes settled jobs last touched before this time. */
  prune(before: Date): Promise<number>;
}
