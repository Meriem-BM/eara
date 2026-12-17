import { type ClaimedJob, type JobClaim, JobKind, type JobStore } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/** The worker's side of the job table (memory_worker), across workspaces. */
export function createPgJobStore(workerDb: Database): JobStore {
  const settle = async (
    { id, attempts }: JobClaim,
    status: 'pending' | 'done' | 'failed',
    runAfter: Date | null,
    errorCode: string | null,
    now: Date,
  ) => {
    await sql`SELECT app_settle_job(${id}, ${attempts}, ${status}, ${runAfter}, ${errorCode}, ${now})`.execute(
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
          kind: JobKind.parse(row.kind),
          payload: row.payload,
          state: row.state,
          attempts: row.attempts,
        }),
      );
    },
    saveState: async ({ id, attempts }, workspaceId, state, now) => {
      const { rows } = await sql<{ saved: boolean }>`SELECT app_save_job_state(
          ${id}, ${attempts}, ${workspaceId}, ${JSON.stringify(state)}::jsonb, ${now}
        ) AS saved`.execute(workerDb);
      return rows[0]?.saved ?? false;
    },
    complete: (claim, now) => settle(claim, 'done', null, null, now),
    retry: (claim, runAfter, errorCode, now) => settle(claim, 'pending', runAfter, errorCode, now),
    fail: (claim, errorCode, now) => settle(claim, 'failed', null, errorCode, now),
    prune: async (before) => {
      const { rows } = await sql<{ removed: number }>`
        SELECT app_prune_jobs(${before}) AS removed`.execute(workerDb);
      return rows[0]?.removed ?? 0;
    },
  };
}
