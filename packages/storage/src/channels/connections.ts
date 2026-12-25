import type { ConnectionDirectory } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../database/connect.ts';

/**
 * Whose chat or account a message came from. A webhook has no person yet, so these functions give
 * back only ids.
 */
export function createPgConnectionDirectory(db: Database): ConnectionDirectory {
  return {
    findConnection: async (channel, externalRef) => {
      const { rows } = await sql<{ connection_id: string; workspace_id: string; owner_id: string }>`
        SELECT * FROM app_connection_for(${channel}, ${externalRef})
      `.execute(db);
      const row = rows[0];
      return row === undefined
        ? null
        : { connectionId: row.connection_id, workspaceId: row.workspace_id, ownerId: row.owner_id };
    },

    findMemberByHandle: async (workspaceId, kind, value) => {
      const { rows } = await sql<{ id: string | null }>`
        SELECT app_member_for_handle(${workspaceId}::uuid, ${kind}, ${value}) AS id
      `.execute(db);
      return rows[0]?.id ?? null;
    },
  };
}
