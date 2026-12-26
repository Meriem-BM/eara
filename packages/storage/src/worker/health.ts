import type { HealthStore, OperationReconcile } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';

// What may have gone wrong, in every workspace (memory_worker).

/** What alerts look at: times, totals and error codes, never whose. */
export function createPgHealthStore(workerDb: Database): HealthStore {
  return {
    read: async (now) => {
      const { rows } = await sql<{
        oldest_job: Date | null;
        oldest_message: Date | null;
        model_failures: number;
        cost_today: number;
        unpriced_today: number;
        answers: number;
        failed_answers: number;
        slow_answers: number;
        unhelpful: number;
      }>`SELECT * FROM app_health(${now})`.execute(workerDb);
      const [row] = rows;
      if (row === undefined) throw new Error('app_health returned no row');
      return {
        oldestJob: row.oldest_job,
        oldestMessage: row.oldest_message,
        modelFailures: row.model_failures,
        costToday: row.cost_today,
        unpricedToday: row.unpriced_today,
        answers: row.answers,
        failedAnswers: row.failed_answers,
        slowAnswers: row.slow_answers,
        unhelpful: row.unhelpful,
      };
    },

    failedJobs: async (since, until) => {
      const { rows } = await sql<{ kind: string; error: string; count: number }>`
        SELECT * FROM app_failed_jobs(${since}, ${until})`.execute(workerDb);
      return rows;
    },
  };
}

/** Changes the agent started and never finished, so the worker can ask if they happened. */
export function createPgOperationReconcile(workerDb: Database): OperationReconcile {
  return {
    stuck: async (before) => {
      const { rows } = await sql<{
        id: string;
        workspace_id: string;
        person_id: string;
        tool: string;
      }>`SELECT * FROM app_stuck_operations(${before})`.execute(workerDb);
      return rows.map((row) => ({
        id: row.id,
        workspaceId: row.workspace_id,
        personId: row.person_id,
        tool: row.tool,
      }));
    },
  };
}
