import type { JobRunDeps } from '../../common/types/jobs.ts';

export interface JobEngineDeps extends JobRunDeps {
  /** How long to wait after this many tries, the last one failing with `error`. Null means give up. */
  waitAfter(error: string, tries: number): number | null;
}

export interface JobEngine {
  /** Removes what is kept of runs that ended before this time. Returns how many. */
  prune(before: Date): Promise<number>;
  /** Gives up the jobs that took the worker down too often to be started again. */
  endCrashed(): Promise<void>;
  /** Lets running jobs finish for a moment. One cut off goes on at the next start. */
  stop(): Promise<void>;
}
