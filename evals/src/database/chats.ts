import { withOwner } from '@eara/db/owner';
import { sql } from 'kysely';

/** When the last part read of each chat was said, by the chat's name. Owner role, evals only. */
export function lastReadIn(adminUrl: string, workspaceId: string): Promise<Map<string, Date>> {
  return withOwner(adminUrl, async (db) => {
    const { rows } = await sql<{ external_id: string; last: Date }>`
      SELECT t.external_id, max(e.occurred_at) AS last
      FROM threads t JOIN episodes e ON e.thread_id = t.id
      WHERE t.workspace_id = ${workspaceId}
      GROUP BY t.external_id`.execute(db);
    return new Map(rows.map((row) => [row.external_id, row.last]));
  });
}
