import { withOwner } from '@eara/db/owner';
import { sql } from 'kysely';

/** Forgets earlier questions, which the agent would read as context. Owner role, evals only. */
export function clearAgentRuns(adminUrl: string, workspaceId: string): Promise<void> {
  return withOwner(adminUrl, async (db) => {
    await sql`DELETE FROM agent_runs WHERE workspace_id = ${workspaceId}`.execute(db);
  });
}
