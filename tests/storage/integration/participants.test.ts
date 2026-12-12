import { createDatabase, type Database } from '@storage/connection/db.ts';
import { createPgScopedStore } from '@storage/scoped/store.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { ids, removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let app: Database;
beforeAll(async () => {
  await seedFixtures();
  await withAdmin((client) =>
    client.query(
      `INSERT INTO people (id, workspace_id, display_name) VALUES ($1, $3, 'Alex Kim'), ($2, $3, 'Alex Kim')`,
      [testUuid(9205), testUuid(9206), ids.workspace],
    ),
  );
  app = createDatabase(testEnv.DATABASE_URL);
});
afterAll(async () => {
  await removeFixtures();
  await app.destroy();
});

describe('matchParticipants (Postgres)', () => {
  it('matches nobody in an empty room', async () => {
    const matched = await createPgScopedStore(app).withScope(scopes.sara, (tx) =>
      tx.matchParticipants([]),
    );
    expect(matched).toEqual([]);
  });

  it('matches by email, then by an unambiguous name, and never across workspaces', async () => {
    const matched = await createPgScopedStore(app).withScope(scopes.sara, (tx) =>
      tx.matchParticipants([
        { name: 'S. Lindqvist', email: 'sara@fernway.test' },
        { name: 'lina', email: null },
        { name: 'Alex Kim', email: null },
        { name: 'Outsider', email: null },
      ]),
    );
    expect(matched).toEqual([ids.sara, ids.lina, null, null]);
  });
});
