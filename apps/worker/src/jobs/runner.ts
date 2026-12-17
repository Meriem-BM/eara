import { type ClaimedJob, type Clock, isEaraError, JobKind, type JobStore } from '@eara/core';
import { logError, logInfo } from '../log.ts';

// The worker's loop over the job table. Each job runs in its own try: one that fails
// waits and is tried again, up to five times; one whose run died comes back when its
// lease runs out. Failures are logged here, the worker's edge, by code only.

export interface JobProgress {
  /** How far the run got, and the workspace once known; a retry starts from it. */
  save(state: unknown, workspaceId: string | null): Promise<void>;
}

export interface JobHandler {
  run(job: ClaimedJob, progress: JobProgress): Promise<void>;
  /** After the last try failed: let whoever waits for it know. */
  giveUp?(job: ClaimedJob): Promise<void>;
}

export interface JobRunnerDeps {
  store: JobStore;
  /** The kinds this worker can run; the rest wait for a worker that can. */
  handlers: Partial<Record<JobKind, JobHandler>>;
  clock: Clock;
}

/** The wait after each failed try. */
const BACKOFF_MS = [30_000, 120_000, 600_000, 3_600_000] as const;
/**
 * A run still going after this is taken to be dead. Well past the slowest job: an
 * email drains its thread (model calls with retries), then up to four 90 s answer runs.
 */
const LEASE_MS = 30 * 60_000;
/** Jobs run side by side in one pass. */
const BATCH = 5;
/** Failures no retry can fix: the input itself is wrong, or not allowed. */
const PERMANENT = new Set(['invalid_input', 'not_found', 'forbidden', 'unauthenticated']);

const errorCode = (error: unknown) =>
  isEaraError(error) ? error.code : error instanceof Error ? error.name : 'unknown';

export async function runJobs(
  deps: JobRunnerDeps,
): Promise<{ done: number; retried: number; failed: number }> {
  const result = { done: 0, retried: 0, failed: 0 };
  const kinds = JobKind.options.filter((kind) => deps.handlers[kind] !== undefined);
  if (kinds.length === 0) return result;
  const claimed = await deps.store.claim(kinds, deps.clock.now(), BATCH, LEASE_MS);
  await Promise.all(
    claimed.map(async (job) => {
      const outcome = await runOne(deps, job);
      result[outcome] += 1;
    }),
  );
  return result;
}

async function runOne(
  deps: JobRunnerDeps,
  job: ClaimedJob,
): Promise<'done' | 'retried' | 'failed'> {
  const handler = deps.handlers[job.kind];
  // Claimed only for kinds with a handler; this keeps the type honest.
  if (handler === undefined) {
    await deps.store.retry(job.id, deps.clock.now(), 'no_handler', deps.clock.now());
    return 'retried';
  }
  let checkpoint = job.state;
  try {
    await handler.run(job, {
      save: async (state, workspaceId) => {
        await deps.store.saveState(job.id, workspaceId, state, deps.clock.now());
        checkpoint = state;
      },
    });
    await deps.store.complete(job.id, deps.clock.now());
    return 'done';
  } catch (error) {
    const code = errorCode(error);
    const wait = BACKOFF_MS[job.attempts - 1];
    if (!PERMANENT.has(code) && wait !== undefined) {
      logError('job failed, will retry', {
        kind: job.kind,
        jobId: job.id,
        attempt: job.attempts,
        error: code,
      });
      const now = deps.clock.now();
      await deps.store.retry(job.id, new Date(now.getTime() + wait), code, now);
      return 'retried';
    }
    logError('job failed for good', {
      kind: job.kind,
      jobId: job.id,
      attempt: job.attempts,
      error: code,
    });
    await notifyFailure(handler, { ...job, state: checkpoint });
    await deps.store.fail(job.id, code, deps.clock.now());
    return 'failed';
  }
}

/** The apology may fail too (the channel is down): then the failure itself is all there is. */
async function notifyFailure(handler: JobHandler, job: ClaimedJob): Promise<void> {
  if (handler.giveUp === undefined) return;
  try {
    await handler.giveUp(job);
    logInfo('job given up, asker told', { kind: job.kind, jobId: job.id });
  } catch (error) {
    logError('job given up, asker not told', {
      kind: job.kind,
      jobId: job.id,
      error: errorCode(error),
    });
  }
}
