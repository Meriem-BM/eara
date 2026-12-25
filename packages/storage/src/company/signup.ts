import type { MemberDirectory, Membership, WorkspaceDirectory } from '@eara/core';
import { sql } from 'kysely';
import { refusalsAsErrors } from '../common/errors/database.ts';
import type { Database } from '../database/connect.ts';

// Signing up, joining and signing in. We don't know who is asking yet, and app_user can't read
// accounts, so each step is one database function that takes an email we already verified.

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

/** Who someone is in a workspace, by the email they signed in with. */
export function createPgMemberDirectory(db: Database): MemberDirectory {
  return {
    findMember: async (workspaceId, email) => {
      const { rows } = await sql<{ id: string | null }>`
        SELECT app_member_for(${workspaceId}::uuid, ${email}) AS id
      `.execute(db);
      return rows[0]?.id ?? null;
    },
  };
}
