import type { Membership, WorkspaceDirectory } from '@eara/core';
import { sql } from 'kysely';
import { refusalsAsErrors } from '../common/errors.ts';
import type { Database } from '../connection/db.ts';

/**
 * Sign-up and joining over app_user, before a scope exists. app_user can't read
 * users or write workspaces, so each step is a definer function that takes only
 * a verified email (see migration 0008).
 */
export function createPgWorkspaceDirectory(db: Database): WorkspaceDirectory {
  return {
    membershipsOf: async (email) => {
      const { rows } = await sql<{ workspace_id: string; name: string; role: Membership['role'] }>`
        SELECT workspace_id, name, role FROM app_workspaces_for(${email})
      `.execute(db);
      return rows.map((row) => ({ workspaceId: row.workspace_id, name: row.name, role: row.role }));
    },
    createCompany: async ({ email, yourName, companyName }) => {
      const { rows } = await sql<{ workspace_id: string; person_id: string; created: boolean }>`
        SELECT workspace_id, person_id, created
        FROM app_create_company(${email}, ${yourName}, ${companyName})
      `.execute(db);
      const row = rows[0];
      if (row === undefined) throw new Error('app_create_company returned no row');
      return { workspaceId: row.workspace_id, personId: row.person_id, created: row.created };
    },
    join: (code, { email, yourName }, now) =>
      refusalsAsErrors(async () => {
        const { rows } = await sql<{ workspace_id: string; person_id: string }>`
          SELECT workspace_id, person_id
          FROM app_join_workspace(${code}, ${email}, ${yourName}, ${now})
        `.execute(db);
        const row = rows[0];
        if (row === undefined) throw new Error('app_join_workspace returned no row');
        return { workspaceId: row.workspace_id, personId: row.person_id };
      }),
  };
}
