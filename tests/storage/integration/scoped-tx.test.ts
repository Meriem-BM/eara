import { createDatabase, type Database } from '@storage/database/connect.ts';
import { createPgScopedStore } from '@storage/memory/reading/store.ts';
import { testEnv } from '@support/db.ts';
import { ids, removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// ScopedTx runs as app_user, so these are RLS tests too: never skip, never delete.

let app: Database;

beforeAll(async () => {
  await seedFixtures();
  app = createDatabase(testEnv.DATABASE_URL, { maxConnections: 1 });
});

afterAll(async () => {
  await app.destroy();
  await removeFixtures();
});

describe('ScopedTx.findVisibleThread', () => {
  it('shows Sara her private 1:1 and the shared meeting', async () => {
    const seen = await createPgScopedStore(app).withScope(scopes.sara, async (tx) => [
      (await tx.findVisibleThread(ids.privateThread))?.id,
      (await tx.findVisibleThread(ids.sharedThread))?.id,
    ]);
    expect(seen).toEqual([ids.privateThread, ids.sharedThread]);
  });

  it("gives Lina the same answer for Sara's private thread as for a thread that doesn't exist", async () => {
    const seen = await createPgScopedStore(app).withScope(scopes.lina, async (tx) => [
      await tx.findVisibleThread(ids.privateThread),
      await tx.findVisibleThread('00000000-0000-4000-8000-00000000dead'),
    ]);
    expect(seen).toEqual([null, null]);
  });

  it('hides threads from a person scoped to a workspace they are not in', async () => {
    const seen = await createPgScopedStore(app).withScope(scopes.outsiderInFernway, (tx) =>
      tx.findVisibleThread(ids.sharedThread),
    );
    expect(seen).toBeNull();
  });
});

describe('ScopedTx.findPerson', () => {
  it('finds people in the scope workspace only', async () => {
    const found = await createPgScopedStore(app).withScope(scopes.lina, async (tx) => [
      (await tx.findPerson(ids.sara))?.displayName,
      await tx.findPerson(ids.outsider),
    ]);
    expect(found).toEqual(['Sara Lindqvist', null]);
  });
});
