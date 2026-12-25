import type { AgentRunExpiry, ExpiryDirectory, Ids, OwedExports } from '@eara/core';
import { sql } from 'kysely';
import { exportOwed } from '../company/privacy.ts';
import type { Database } from '../database/connect.ts';
import { enqueueJob } from './queues.ts';

// What the worker has to erase or send because its time has come, in every workspace
// (memory_worker). These functions only give it ids, and the address an export goes to.

/** Saved agent runs that can no longer be continued. */
export function createPgAgentRunExpiry(workerDb: Database): AgentRunExpiry {
  return {
    expireBefore: async (now) => {
      const { rows } = await sql<{ expired: number }>`
        SELECT app_expire_agent_runs(NULL, ${now}) AS expired`.execute(workerDb);
      return rows[0]?.expired ?? 0;
    },
  };
}

/** Workspaces that only keep memory for a while, and people who were removed. */
export function createPgExpiryDirectory(workerDb: Database): ExpiryDirectory {
  return {
    limited: async () => {
      const { rows } = await sql<{ workspace_id: string; keep_days: number }>`
        SELECT * FROM app_workspaces_that_expire()`.execute(workerDb);
      return rows.map((row) => ({ workspaceId: row.workspace_id, keepDays: row.keep_days }));
    },

    removedBefore: async (before) => {
      const { rows } = await sql<{ workspace_id: string; person_id: string }>`
        SELECT * FROM app_removed_before(${before})`.execute(workerDb);
      return rows.map((row) => ({ workspaceId: row.workspace_id, personId: row.person_id }));
    },
  };
}

/** The exports that removed people are still owed. */
export function createPgOwedExports(workerDb: Database, ids: Ids): OwedExports {
  const owed = async () => {
    const { rows } = await sql<{ workspace_id: string; person_id: string; email: string }>`
      SELECT * FROM app_owed_exports()`.execute(workerDb);
    return rows.map((row) => ({
      scope: { workspaceId: row.workspace_id, personId: row.person_id },
      email: row.email,
    }));
  };

  return {
    isOwed: async ({ personId }) => (await owed()).some(({ scope }) => scope.personId === personId),

    sent: async ({ workspaceId, personId }, at) => {
      await sql`SELECT app_export_sent(${workspaceId}, ${personId}, ${at})`.execute(workerDb);
    },

    queueAgain: async (now) => {
      for (const { scope, email } of await owed()) {
        await enqueueJob(workerDb, ids, exportOwed(scope, email, now, null), now);
      }
    },
  };
}
