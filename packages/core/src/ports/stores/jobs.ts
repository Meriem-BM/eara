import type { JobKind, JobPayload } from '../../contracts/jobs.ts';

interface NewJobOf<K extends JobKind> {
  kind: K;
  /** The source event: a second job for the same one is dropped. */
  dedupeKey: string;
  /** Null when the workspace isn't known yet (an email before it's read). */
  workspaceId: string | null;
  payload: JobPayload<K>;
}

/** A job of any kind, carrying what that kind carries. */
export type NewJob = { [K in JobKind]: NewJobOf<K> }[JobKind];

/** Where webhooks hand work on. */
export interface JobQueue {
  enqueue(job: NewJob, now: Date): Promise<'queued' | 'duplicate'>;
}

export interface ClaimedJob {
  id: string;
  kind: JobKind;
  /** As it came back from the database: not parsed yet. */
  payload: unknown;
  /** How far an earlier run got; {} at first. */
  state: unknown;
  /** This run included. */
  attempts: number;
}

/** Which claim on a job: each one is a new attempt, and only the latest may change the job. */
export type JobClaim = Pick<ClaimedJob, 'id' | 'attempts'>;

/** The worker's side: claim, record progress, settle. */
export interface JobStore {
  /** Due jobs of these kinds, and running ones whose lease ran out, each to one worker. */
  claim(
    kinds: readonly JobKind[],
    now: Date,
    limit: number,
    leaseMs: number,
  ): Promise<ClaimedJob[]>;
  /** False when another worker has claimed the job since: this run should stop. */
  saveState(
    claim: JobClaim,
    workspaceId: string | null,
    state: unknown,
    now: Date,
  ): Promise<boolean>;
  /** Clears what the job carried. */
  complete(claim: JobClaim, now: Date): Promise<void>;
  retry(claim: JobClaim, runAfter: Date, errorCode: string, now: Date): Promise<void>;
  /** Gives up; clears what the job carried. */
  fail(claim: JobClaim, errorCode: string, now: Date): Promise<void>;
  /** Removes settled jobs last touched before this time. */
  prune(before: Date): Promise<number>;
}
