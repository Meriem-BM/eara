import type { Clock, ModelUsage } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';

/** Counts model calls and what they cost. A write that fails goes to `onError`, and nothing waits. */
export function createPgModelUsage(
  db: Database,
  clock: Clock,
  onError: (error: unknown) => void,
): ModelUsage {
  const add = (task: string, model: string, failed: boolean, costUsd: number | null) => {
    sql`SELECT app_add_model_usage(${clock.now()}, ${task}, ${model}, ${failed}, ${costUsd})`
      .execute(db)
      .catch(onError);
  };
  return {
    recordModelCall: ({ task, model, costUsd }) => add(task, model, false, costUsd ?? null),
    recordModelFailure: ({ task, model }) => add(task, model, true, null),
  };
}
