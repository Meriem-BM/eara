import type { Ids, JobQueue } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/** Where webhooks (app_user) and the worker's briefings hand work on. */
export function createPgJobQueue(db: Database, ids: Ids): JobQueue {
  return {
    enqueue: async (job, now) => {
      const { rows } = await sql<{ queued: boolean }>`
        SELECT app_enqueue_job(
          ${ids.uuid()}, ${job.kind}, ${job.dedupeKey}, ${job.workspaceId},
          ${JSON.stringify(job.payload)}::jsonb, ${now}
        ) AS queued`.execute(db);
      return rows[0]?.queued === true ? 'queued' : 'duplicate';
    },
  };
}
