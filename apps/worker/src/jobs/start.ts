import { DBOS } from '@dbos-inc/dbos-sdk';
import { logError } from '@eara/config';
import { z } from 'zod';
import type { JobRunDeps } from '../common/types/jobs.ts';
import { giveUpJob, NO_HANDLER, tryJob } from './run.ts';

// Jobs are run by DBOS, a library that keeps its queues and what each run finished in
// Postgres. What it saves is outside row-level security, so it is only ever given a job's
// id: what the job carries stays in the `jobs` table, cleared when the job ends.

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

/** Jobs that may run side by side: in all, and in one conversation. */
const CHAT = { workerConcurrency: 5, partitionConcurrency: 1 };
const BACKGROUND = { workerConcurrency: 3 };
/** A job that takes the whole worker down with it is not started for ever. */
const MAX_CRASHES = 5;
const AT_ONCE = 100;
/** Less than main.ts gives everything to finish. */
const WAIT_AT_STOP_MS = 18_000;

/** One try at a job, as `app_enqueue_job` queues the first one. */
const Try = z.object({
  jobId: z.uuid(),
  tries: z.number().int().positive(),
  /** Times it only waited for its service to be set up: not tries, and never too many. */
  waits: z.number().int().nonnegative().default(0),
  queue: z.string(),
  conversation: z.string().nullable(),
});

export async function startJobs(databaseUrl: string, deps: JobEngineDeps): Promise<JobEngine> {
  registerRun(deps);
  DBOS.setConfig({
    name: 'eara',
    systemDatabaseUrl: databaseUrl,
    // `pnpm db:migrate` creates the tables. This role may only use them.
    runMigrations: false,
    // DBOS only goes on with a run that has the same version and worker name. Both are
    // fixed, so a restart or a new release finishes what the last one left. Two workers
    // at once would share the name, and a job could run twice.
    applicationVersion: 'worker',
    executorID: 'worker',
    logger,
  });
  await DBOS.launch();
  await DBOS.registerQueue('chat', CHAT);
  await DBOS.registerQueue('background', BACKGROUND);

  return {
    prune: async (before) => {
      const old = await DBOS.listWorkflows({
        completedBefore: before.toISOString(),
        limit: AT_ONCE,
        loadInput: false,
        loadOutput: false,
      });
      if (old.length > 0) await DBOS.deleteWorkflows(old.map((run) => run.workflowID));
      return old.length;
    },
    endCrashed: async () => {
      const crashed = await DBOS.listWorkflows({
        status: 'MAX_RECOVERY_ATTEMPTS_EXCEEDED',
        limit: AT_ONCE,
        loadOutput: false,
      });
      for (const { workflowID, input } of crashed) {
        await giveUpJob(deps, Try.parse(input?.[0]).jobId, 'crashed');
        await DBOS.deleteWorkflows([workflowID]);
      }
    },
    stop: () => DBOS.shutdown({ workflowCompletionTimeoutMS: WAIT_AT_STOP_MS }),
  };
}

/**
 * Tries a job once. A failure queues the next try for later instead of waiting here, so a
 * job that keeps failing holds up neither its queue nor its conversation.
 */
function registerRun(deps: JobEngineDeps): void {
  const run = DBOS.registerWorkflow(
    async (input: unknown): Promise<void> => {
      const { jobId, tries, waits, queue, conversation } = Try.parse(input);
      const error = await DBOS.runStep(() => tryJob(deps, jobId), { name: 'try' });
      if (error === null) return;

      const wait = deps.waitAfter(error, tries);
      if (wait === null) {
        await DBOS.runStep(() => giveUpJob(deps, jobId, error), {
          name: 'give up',
          retriesAllowed: true,
        });
        return;
      }
      logError('job failed, will retry', { jobId, tries, error });
      const next = error === NO_HANDLER ? { tries, waits: waits + 1 } : { tries: tries + 1, waits };
      await DBOS.startWorkflow(run, {
        workflowID: `${jobId}:${next.tries + next.waits}`,
        queueName: queue,
        enqueueOptions: {
          delaySeconds: wait / 1000,
          ...(conversation === null ? {} : { queuePartitionKey: conversation }),
        },
      })({ jobId, ...next, queue, conversation });
    },
    { name: 'run_job', maxRecoveryAttempts: MAX_CRASHES },
  );
}

/** Its errors name ids and codes at most, as that is all it is given. */
const logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: (entry: unknown) =>
    logError('job engine error', { error: entry instanceof Error ? entry.message : String(entry) }),
};
