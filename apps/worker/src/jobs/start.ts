import { DBOS } from '@dbos-inc/dbos-sdk';
import { logError } from '@eara/config';
import { NOT_YET } from '../common/errors/not-yet.ts';
import { giveUpJob, NO_HANDLER, tryJob } from './run.ts';
import { Try } from './schemas/try.ts';
import type { JobEngine, JobEngineDeps } from './types/engine.ts';

// DBOS runs the jobs. It keeps its queues and results in Postgres, outside row-level security, so
// it is only ever given a job's id. What the job carries stays in the `jobs` table, cleared when it
// ends.

/** Jobs that may run side by side: in all, and in one conversation. */
const CHAT = { workerConcurrency: 5, partitionConcurrency: 1 };
const BACKGROUND = { workerConcurrency: 3 };
/** A job that takes the whole worker down with it is not started for ever. */
const MAX_CRASHES = 5;
const AT_ONCE = 100;
/** Less than main.ts gives everything to finish. */
const WAIT_AT_STOP_MS = 18_000;

export async function startJobs(databaseUrl: string, deps: JobEngineDeps): Promise<JobEngine> {
  registerRun(deps);
  DBOS.setConfig({
    name: 'eara',
    systemDatabaseUrl: databaseUrl,
    // `pnpm db:migrate` creates the tables. This role may only use them.
    runMigrations: false,
    // DBOS only goes on with a run of the same version and worker name. Both are fixed, so a
    // restart finishes what the last one left. Two workers at once could run a job twice.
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
      if (error !== NOT_YET) logError('job failed, will retry', { jobId, tries, error });
      const isWaiting = error === NO_HANDLER || error === NOT_YET;
      const next = isWaiting ? { tries, waits: waits + 1 } : { tries: tries + 1, waits };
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
