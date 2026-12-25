import type { JobContent, JobKind } from '../../contracts/jobs.ts';

// Work that is queued, and tried again when it fails.

/** A job of any kind, carrying what that kind carries. */
export type NewJob = JobContent & {
  /** The source event: a second job for the same one is dropped. */
  dedupeKey: string;
  /** Null when the workspace isn't known yet (an email before it's read). */
  workspaceId: string | null;
};

/** Where webhooks hand work on. */
export interface JobQueue {
  enqueue(job: NewJob, now: Date): Promise<'queued' | 'duplicate'>;
}

/** A job that hasn't ended, as its run finds it. */
export interface OpenJob {
  id: string;
  kind: JobKind;
  /** As it came back from the database: not parsed yet. */
  payload: unknown;
  /** How far an earlier run got, {} at first. */
  state: unknown;
}

/** The worker's side: what a job carries, how far it got, and how it ended. */
export interface JobStore {
  /** Null when it has ended, or its workspace was deleted. */
  open(id: string): Promise<OpenJob | null>;
  saveState(id: string, workspaceId: string | null, state: unknown, now: Date): Promise<void>;
  /** Clears what the job carried. */
  complete(id: string, now: Date): Promise<void>;
  /** Gives up, and clears what the job carried. */
  fail(id: string, errorCode: string, now: Date): Promise<void>;
  /** Removes jobs last touched before this time. */
  prune(before: Date): Promise<number>;
}
