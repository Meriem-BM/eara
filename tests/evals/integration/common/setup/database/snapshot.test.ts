import { removeWorkspace, seedFernway, stableUuid } from '@eara/db/seed';
import { restoreWorkspace, snapshotWorkspace } from '@evals/common/setup/database/snapshot.ts';
import { countRows, ownerUrl, withOwner } from '@support/db.ts';
import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';

const workspace = { id: stableUuid('workspace:db-snapshot-test'), name: 'Fernway' };

afterAll(() => removeWorkspace(ownerUrl, workspace.id));

describe('snapshotWorkspace / restoreWorkspace', () => {
  it('restores exactly what was saved, replacing whatever is there now', async () => {
    const seeded = await seedFernway(ownerUrl, workspace);
    const saved = await snapshotWorkspace(ownerUrl, workspace.id);
    const before = await countRows(workspace.id);

    // Change the workspace after the snapshot: restoring must undo it.
    const sara = seeded.people.find((p) => p.name === 'Sara');
    await withOwner((db) =>
      sql`UPDATE people SET display_name = 'Changed' WHERE id = ${sara?.personId}`.execute(db),
    );
    await restoreWorkspace(ownerUrl, saved);

    expect(await snapshotWorkspace(ownerUrl, workspace.id)).toEqual(saved);
    expect(await countRows(workspace.id)).toEqual(before);
    expect(saved.tables.people).toHaveLength(seeded.people.length);
  });

  it('takes the same snapshot of the same rows, however Postgres happens to store them', async () => {
    await seedFernway(ownerUrl, workspace);
    const first = await snapshotWorkspace(ownerUrl, workspace.id);
    // An update writes a new copy of the row at the end of the table: same content, new place.
    await withOwner((db) =>
      sql`UPDATE identities SET confidence = confidence WHERE id = (
            SELECT id FROM identities WHERE workspace_id = ${workspace.id} ORDER BY ctid LIMIT 1)`.execute(
        db,
      ),
    );
    expect(await snapshotWorkspace(ownerUrl, workspace.id)).toEqual(first);
  });
});
