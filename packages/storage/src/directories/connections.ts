import type { ConnectionDirectory } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/**
 * Lookups for webhooks, over the app_user connection. app_user can't read
 * connections or identities without a scope, so these go through the narrow
 * definer functions, which return ids only.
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
