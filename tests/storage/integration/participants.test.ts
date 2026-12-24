import { createDatabase, type Database } from '@storage/database/connect.ts';
import { createPgScopedStore } from '@storage/memory/reading/store.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { ids, removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const nadia = testUuid(9207);

let app: Database;
beforeAll(async () => {
  await seedFixtures();
  await withAdmin(async (client) => {
    await client.query(
      `INSERT INTO people (id, workspace_id, display_name)
       VALUES ($1, $4, 'Alex Kim'), ($2, $4, 'Alex Kim'), ($3, $4, 'Nadia Roy')`,
      [testUuid(9205), testUuid(9206), nadia, ids.workspace],
    );
    await client.query(
      `INSERT INTO identities (workspace_id, person_id, kind, value)
       VALUES ($1, $2, 'email', 'nadia@fernway.test')`,
      [ids.workspace, nadia],
    );
  });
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

  it('knows people by their email address, whatever its case', async () => {
    const found = await createPgScopedStore(app).withScope(scopes.sara, (tx) =>
      tx.findPeopleByEmail(['Nadia@Fernway.test', 'nadia@client.example']),
    );
    expect(found).toEqual([nadia, null]);
  });

  it("a guest with someone's name and another email is not that person", async () => {
    const matched = await createPgScopedStore(app).withScope(scopes.sara, (tx) =>
      tx.matchParticipants([
        { name: 'Nadia Roy', email: 'nadia@client.example' },
        { name: 'Nadia Roy', email: null },
      ]),
    );
    expect(matched).toEqual([null, nadia]);
  });
});
