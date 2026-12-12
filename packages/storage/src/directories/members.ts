import type { MemberDirectory } from '@eara/core';
import { sql } from 'kysely';
import type { Database } from '../connection/db.ts';

/**
 * MemberDirectory over the app_user connection. app_user can't read users, so this
 * goes through app_member_for(), which returns nothing but the person id.
 */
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
