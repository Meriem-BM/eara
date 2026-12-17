import { type ClaimedJob, JobKind, type JobStore } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/** The worker's side of the job table (memory_worker), across workspaces. */
export function createPgJobStore(workerDb: Database): JobStore {
  const settle = async (
    id: string,
    status: 'pending' | 'done' | 'failed',
    runAfter: Date | null,
    errorCode: string | null,
    now: Date,
  ) => {
    await sql`SELECT app_settle_job(${id}, ${status}, ${runAfter}, ${errorCode}, ${now})`.execute(
      workerDb,
    );
  };
  return {
    claim: async (kinds, now, limit, leaseMs) => {
      const { rows } = await sql<{
        id: string;
        kind: string;
        payload: unknown;
        state: unknown;
        attempts: number;
      }>`SELECT * FROM app_claim_jobs(
          ${sql.val([...kinds])}::text[], ${now}, ${limit}, ${`${leaseMs} milliseconds`}::interval
        )`.execute(workerDb);
      return rows.map(
        (row): ClaimedJob => ({
          id: row.id,
          // The table's CHECK allows only these kinds.
          kind: JobKind.parse(row.kind),
          payload: row.payload,
          state: row.state,
          attempts: row.attempts,
        }),
      );
    },
    saveState: async (id, workspaceId, state, now) => {
      await sql`SELECT app_save_job_state(
          ${id}, ${workspaceId}, ${JSON.stringify(state)}::jsonb, ${now}
        )`.execute(workerDb);
    },
    complete: (id, now) => settle(id, 'done', null, null, now),
    retry: (id, runAfter, errorCode, now) => settle(id, 'pending', runAfter, errorCode, now),
    fail: (id, errorCode, now) => settle(id, 'failed', null, errorCode, now),
    prune: async (before) => {
      const { rows } = await sql<{ removed: number }>`
        SELECT app_prune_jobs(${before}) AS removed`.execute(workerDb);
      return rows[0]?.removed ?? 0;
    },
  };
}
