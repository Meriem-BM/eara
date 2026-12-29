import { removeWorkspace, seedFernway, stableUuid } from '@eara/db/seed';
import { clearAgentRuns } from '@evals/common/setup/database/agent-runs.ts';
import { ownerUrl, withOwner } from '@support/db.ts';
import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';

const evaluated = { id: stableUuid('workspace:agent-runs-test'), name: 'Fernway' };
const other = { id: stableUuid('workspace:agent-runs-other'), name: 'Other' };

afterAll(async () => {
  await removeWorkspace(ownerUrl, evaluated.id);
  await removeWorkspace(ownerUrl, other.id);
});

async function addRun(workspace: { id: string }, personId: string | undefined) {
  await withOwner((db) =>
    sql`INSERT INTO agent_runs (id, workspace_id, person_id, surface, origin, status, question, model, created_at)
        VALUES (gen_random_uuid(), ${workspace.id}, ${personId}, 'chat', 'eval', 'completed', 'Q?', 'agent@fake', now())`.execute(
      db,
    ),
  );
}

const runsIn = (workspace: { id: string }) =>
  withOwner(async (db) => {
    const result = await sql<{ n: number }>`
      SELECT count(*)::int AS n FROM agent_runs WHERE workspace_id = ${workspace.id}`.execute(db);
    return result.rows[0]?.n;
  });

describe('clearAgentRuns', () => {
  it("forgets one workspace's runs, so each eval question starts with no earlier turns", async () => {
    const asker = (await seedFernway(ownerUrl, evaluated)).people[0]?.personId;
    const elsewhere = (await seedFernway(ownerUrl, other)).people[0]?.personId;
    await addRun(evaluated, asker);
    await addRun(other, elsewhere);

    await clearAgentRuns(ownerUrl, evaluated.id);

    expect(await runsIn(evaluated)).toBe(0);
    expect(await runsIn(other)).toBe(1);
  });
});
