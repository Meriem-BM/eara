import { withOwner } from '@eara/db/owner';
import { sql } from 'kysely';

export interface UnhelpfulRun {
  id: string;
  question: string;
  /** Where it was asked. */
  origin: string;
  /** Every name its company knows someone by. */
  names: string[];
}

/** What people asked and gave the answer a 👎, newest first. Owner role, evals only. */
export function unhelpfulRuns(adminUrl: string, limit: number): Promise<UnhelpfulRun[]> {
  return withOwner(adminUrl, async (db) => {
    const { rows } = await sql<UnhelpfulRun>`
      SELECT r.id, r.question, r.origin,
        ARRAY(SELECT p.display_name FROM people p WHERE p.workspace_id = r.workspace_id
              UNION SELECT e.canonical_name FROM entities e WHERE e.workspace_id = r.workspace_id
              UNION SELECT w.name FROM workspaces w WHERE w.id = r.workspace_id) AS names
      FROM agent_runs r
      WHERE r.helpful = false AND r.question <> ''
      ORDER BY r.created_at DESC
      LIMIT ${limit}`.execute(db);
    return rows;
  });
}
