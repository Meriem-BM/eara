import type { OperationReconcile } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/** OperationReconcile over the memory_worker connection: one function, across workspaces. */
export function createOperationReconcile(db: Database): OperationReconcile {
  return {
    stuck: async (before) => {
      const { rows } = await sql<{
        id: string;
        workspace_id: string;
        person_id: string;
        tool: string;
      }>`SELECT * FROM app_stuck_operations(${before})`.execute(db);
      return rows.map((row) => ({
        id: row.id,
        workspaceId: row.workspace_id,
        personId: row.person_id,
        tool: row.tool,
      }));
    },
  };
}
