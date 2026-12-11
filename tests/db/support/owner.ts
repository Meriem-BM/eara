import { withOwner as connect } from '@db/common/owner.ts';
import { type Kysely, sql } from 'kysely';
import { z } from 'zod';

export const ownerUrl = z
  .object({ DATABASE_ADMIN_URL: z.url() })
  .parse(process.env).DATABASE_ADMIN_URL;

export const withOwner = <T>(fn: (db: Kysely<unknown>) => Promise<T>) => connect(ownerUrl, fn);

/** Rows per table in a workspace, to compare before and after. */
export function countRows(workspaceId: string) {
  return withOwner(async (db) => {
    const result = await sql<{ people: number; identities: number; records: number }>`
      SELECT (SELECT count(*)::int FROM people WHERE workspace_id = ${workspaceId}) AS people,
             (SELECT count(*)::int FROM identities WHERE workspace_id = ${workspaceId}) AS identities,
             (SELECT count(*)::int FROM records WHERE workspace_id = ${workspaceId}) AS records
    `.execute(db);
    return result.rows[0];
  });
}
