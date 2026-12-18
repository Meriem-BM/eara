import { withOwner } from '@eara/db/owner';
import { sql } from 'kysely';

// Every eval question is asked on the same story day, and the agent reads the asker's
// turns from the last day as context. Forgetting the runs before each question keeps
// one question's answer out of the next one. Owner role, evals only.

export function clearAgentRuns(adminUrl: string, workspaceId: string): Promise<void> {
  return withOwner(adminUrl, async (db) => {
    await sql`DELETE FROM agent_runs WHERE workspace_id = ${workspaceId}`.execute(db);
  });
}
