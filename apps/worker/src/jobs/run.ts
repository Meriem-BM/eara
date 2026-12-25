import { logError, logInfo } from '@eara/config';
import { JOBS, type JobKind, type JobPayload, type OpenJob } from '@eara/core';
import type { z } from 'zod';
import { errorCode } from '../common/errors/code.ts';
import type { JobHandler, JobHandlers, JobRunDeps } from '../common/types/jobs.ts';

const SCHEMAS: { [K in JobKind]: z.ZodType<JobPayload<K>> } = JOBS;

/** Its service isn't set up, or was switched off after the job was queued. */
export const NO_HANDLER = 'no_handler';

/**
 * Tries a job once, from where an earlier try got to. Returns null when there is nothing
 * left to do, or the code of what went wrong: never the error, which may quote content.
 */
export async function tryJob(deps: JobRunDeps, id: string): Promise<string | null> {
  try {
    const job = await deps.store.open(id);
    if (job === null) return null;
    const error = await runHandler(deps, job.kind, job);
    if (error !== null) return error;
    await deps.store.complete(id, deps.clock.now());
    return null;
  } catch (error) {
    return errorCode(error);
  }
}

/** Tells whoever waits for it, when someone does, and ends the job. */
export async function giveUpJob(deps: JobRunDeps, id: string, error: string): Promise<void> {
  const job = await deps.store.open(id);
  if (job === null) return;
  logError('job failed for good', { kind: job.kind, jobId: id, error });
  await tellAsker(deps.handlers, job.kind, job);
  await deps.store.fail(id, error, deps.clock.now());
}

async function runHandler<K extends JobKind>(
  { handlers, store, clock }: JobRunDeps,
  kind: K,
  job: OpenJob,
): Promise<string | null> {
  const handler: JobHandlers[K] = handlers[kind];
  if (handler === undefined) return NO_HANDLER;
  const payload = parsePayload(kind, job.payload);
  // It won't read any better next time.
  if (payload === null) return 'invalid_input';
  await handler.run(
    { ...job, payload },
    { save: (state, workspaceId) => store.saveState(job.id, workspaceId, state, clock.now()) },
  );
  return null;
}

/** This may fail too (the channel is down): then the failure itself is all there is. */
async function tellAsker<K extends JobKind>(
  handlers: JobHandlers,
  kind: K,
  job: OpenJob,
): Promise<void> {
  const handler: JobHandler<K> | undefined = handlers[kind];
  const payload = parsePayload(kind, job.payload);
  if (handler?.giveUp === undefined || payload === null) return;
  const logged = { kind, jobId: job.id };
  try {
    await handler.giveUp({ ...job, payload });
    logInfo('job given up, asker told', logged);
  } catch (error) {
    logError('job given up, asker not told', { ...logged, error: errorCode(error) });
  }
}

/** What a job of this kind carries, read back from the database. Null when it doesn't parse. */
function parsePayload<K extends JobKind>(kind: K, payload: unknown): JobPayload<K> | null {
  return SCHEMAS[kind].safeParse(payload).data ?? null;
}
