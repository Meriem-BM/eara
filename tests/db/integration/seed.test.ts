import { removeWorkspace, seedFernway, stableUuid } from '@eara/db/seed';
import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';
import { countRows, ownerUrl, withOwner } from '../support/owner.ts';

const workspace = { id: stableUuid('workspace:db-seed-test'), name: 'Fernway' };

afterAll(() => removeWorkspace(ownerUrl, workspace.id));

describe('seedFernway', () => {
  it('creates members with logins, contacts without, and is idempotent', async () => {
    const first = await seedFernway(ownerUrl, workspace);
    const before = await countRows(workspace.id);
    const second = await seedFernway(ownerUrl, workspace);

    expect(second).toEqual(first);
    expect(await countRows(workspace.id)).toEqual(before);
    expect(first.people.filter((p) => p.userId === null).map((p) => p.role)).toEqual([null]);
    const members = await withOwner((db) =>
      sql<{ n: number }>`SELECT count(*)::int AS n FROM people
                         WHERE workspace_id = ${workspace.id} AND user_id IS NOT NULL`.execute(db),
    );
    expect(members.rows[0]?.n).toBe(first.people.filter((p) => p.userId !== null).length);
  });
});
