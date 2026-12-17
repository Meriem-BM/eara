import { logError, logInfo } from '@eara/config';
import { type ClaimedJob, JobKind } from '@eara/core';
import { errorCode } from '../common/errors/code.ts';
import type { Job, JobHandler, JobHandlers, JobRunnerDeps, Outcome } from '../common/types/jobs.ts';
import { parsePayload } from '../common/utils/payload.ts';
import { after, MINUTE_MS } from '../common/utils/time.ts';
import { retryWait } from './retry.ts';

/** Jobs run side by side in one pass. */
const BATCH = 5;
/**
 * A run still going after this is taken to be dead, and its job claimed again. Well past
 * the slowest job: an email drains its thread (model calls with retries), then up to four
 * 90 s answer runs.
 */
const LEASE_MS = 30 * MINUTE_MS;

/** This run took longer than its lease, and the job is another worker's now. */
class ClaimLost extends Error {}

/** Runs the jobs that are due, side by side: one that fails doesn't touch the others. */
export async function runJobs(deps: JobRunnerDeps): Promise<Record<Outcome, number>> {
  const result = { done: 0, retried: 0, failed: 0 };
  const kinds = JobKind.options.filter((kind) => deps.handlers[kind] !== undefined);
  if (kinds.length === 0) return result;

  const jobs = await deps.store.claim(kinds, deps.clock.now(), BATCH, LEASE_MS);
  await Promise.all(
    jobs.map(async (job) => {
      const outcome = await runJob(deps, job.kind, job);
      result[outcome] += 1;
    }),
  );
  return result;
}

async function runJob<K extends JobKind>(
  deps: JobRunnerDeps,
  kind: K,
  claimed: ClaimedJob,
): Promise<Outcome> {
  const { store, handlers, clock } = deps;
  const handler: JobHandlers[K] = handlers[kind];
  // Only kinds with a handler are claimed; this keeps the type honest.
  if (handler === undefined) {
    await store.retry(claimed, clock.now(), 'no_handler', clock.now());
    return 'retried';
  }
  const payload = parsePayload(kind, claimed.payload);
  if (payload === null) {
    // It won't read any better next time.
    logError('job unreadable', logged(claimed));
    await store.fail(claimed, 'invalid_input', clock.now());
    return 'failed';
  }
  const job = { ...claimed, payload };

  let state = job.state;
  try {
    await handler.run(job, {
      save: async (next, workspaceId) => {
        const saved = await store.saveState(job, workspaceId, next, clock.now());
        if (!saved) throw new ClaimLost();
        state = next;
      },
    });
    await store.complete(job, clock.now());
    return 'done';
  } catch (error) {
    if (error instanceof ClaimLost) {
      logError('job taken over by another worker', logged(job));
      return 'retried';
    }
    return retryOrGiveUp(deps, handler, { ...job, state }, errorCode(error));
  }
}

async function retryOrGiveUp<K extends JobKind>(
  { store, clock }: JobRunnerDeps,
  handler: JobHandler<K>,
  job: Job<K>,
  error: string,
): Promise<Outcome> {
  const failure = { ...logged(job), attempt: job.attempts, error };
  const wait = retryWait(error, job.attempts);
  if (wait !== null) {
    logError('job failed, will retry', failure);
    const now = clock.now();
    await store.retry(job, after(now, wait), error, now);
    return 'retried';
  }
  logError('job failed for good', failure);
  await tellAsker(handler, job);
  await store.fail(job, error, clock.now());
  return 'failed';
}

/** This may fail too (the channel is down): then the failure itself is all there is. */
async function tellAsker<K extends JobKind>(handler: JobHandler<K>, job: Job<K>): Promise<void> {
  if (handler.giveUp === undefined) return;
  try {
    await handler.giveUp(job);
    logInfo('job given up, asker told', logged(job));
  } catch (error) {
    logError('job given up, asker not told', { ...logged(job), error: errorCode(error) });
  }
}

const logged = (job: ClaimedJob) => ({ kind: job.kind, jobId: job.id });
