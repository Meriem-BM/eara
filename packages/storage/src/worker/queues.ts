import {
  type Ids,
  type InboundQueue,
  JobKind,
  type JobQueue,
  type JobStore,
  laneOf,
  type NewJob,
} from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';
import type { Tx } from '../database/scope.ts';

// The work waiting for the worker: queued jobs, and messages to read into memory.

/** Where webhooks and the worker's schedule hand work on. */
export function createPgJobQueue(db: Database, ids: Ids): JobQueue {
  return { enqueue: (job, now) => enqueueJob(db, ids, job, now) };
}

/** Queues a job. Inside a transaction, it is kept or undone with the rest. */
export async function enqueueJob(
  db: Database | Tx,
  ids: Ids,
  job: NewJob,
  now: Date,
): Promise<'queued' | 'duplicate'> {
  const { queue, conversation } = laneOf(job);
  const { rows } = await sql<{ queued: boolean }>`
    SELECT app_enqueue_job(
      ${ids.uuid()}, ${job.kind}, ${job.dedupeKey}, ${job.workspaceId},
      ${JSON.stringify(job.payload)}::jsonb, ${now}, ${queue}, ${conversation}
    ) AS queued`.execute(db);
  return rows[0]?.queued === true ? 'queued' : 'duplicate';
}

/** Opens and ends jobs, for every workspace (memory_worker). */
export function createPgJobStore(workerDb: Database): JobStore {
  const settle = async (
    id: string,
    status: 'done' | 'failed',
    errorCode: string | null,
    now: Date,
  ) => {
    await sql`SELECT app_settle_job(${id}, ${status}, ${errorCode}, ${now})`.execute(workerDb);
  };

  return {
    open: async (id) => {
      const { rows } = await sql<{ kind: string; payload: unknown; state: unknown }>`
        SELECT * FROM app_open_job(${id})`.execute(workerDb);
      const [row] = rows;
      if (row === undefined) return null;
      return { id, kind: JobKind.parse(row.kind), payload: row.payload, state: row.state };
    },

    saveState: async (id, workspaceId, state, now) => {
      await sql`SELECT app_save_job_state(
        ${id}, ${workspaceId}, ${JSON.stringify(state)}::jsonb, ${now}
      )`.execute(workerDb);
    },

    complete: (id, now) => settle(id, 'done', null, now),

    fail: (id, errorCode, now) => settle(id, 'failed', errorCode, now),

    prune: async (before) => {
      const { rows } = await sql<{ removed: number }>`
        SELECT app_prune_jobs(${before}) AS removed`.execute(workerDb);
      return rows[0]?.removed ?? 0;
    },
  };
}

/** Which conversations are ready to read, in every workspace. Only ids, never the messages. */
export function createPgInboundQueue(workerDb: Database): InboundQueue {
  return {
    readyThreads: async (quietBefore, maxBatch) => {
      const { rows } = await sql<{
        workspace_id: string;
        connection_id: string;
        owner_id: string;
        thread_external_id: string;
      }>`SELECT * FROM app_ready_inbound(${quietBefore}, ${maxBatch})`.execute(workerDb);
      return rows.map((row) => ({
        workspaceId: row.workspace_id,
        connectionId: row.connection_id,
        ownerId: row.owner_id,
        threadExternalId: row.thread_external_id,
      }));
    },
  };
}
