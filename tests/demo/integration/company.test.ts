import { openCompany } from '@demo/company.ts';
import { removeWorkspace } from '@eara/db/seed';
import { createPgScopedStore } from '@eara/storage';
import { openDatabases, ownerUrl, withAdmin } from '@support/db.ts';
import { afterAll, describe, expect, it } from 'vitest';

const databases = openDatabases();
const company = await openCompany(ownerUrl);

afterAll(async () => {
  await removeWorkspace(ownerUrl, company.workspaceId);
  await databases.close();
});

/** What someone may read of the one-on-one between Sara and Omar. */
async function privateWordsSeenBy(name: string) {
  const person = company.people.find((each) => each.name.startsWith(name));
  if (person === undefined) throw new Error(`${name} isn't in the demo`);
  const { rows } = await withAdmin((client) =>
    client.query<{ id: string }>(
      `SELECT id FROM threads WHERE workspace_id = $1 AND title = '1:1 Sara + Omar'`,
      [company.workspaceId],
    ),
  );
  const [thread] = rows;
  if (thread === undefined) throw new Error('the one-on-one is missing');
  const scope = { workspaceId: company.workspaceId, personId: person.id };
  return createPgScopedStore(databases.app).withScope(scope, (store) =>
    store.listEpisodesOf(thread.id),
  );
}

describe('the demo company', () => {
  it('loads on today’s tables, with its members and nobody from outside', () => {
    expect(company.name).toBe('Fernway');
    expect(company.people.map(({ name }) => name).sort()).toEqual([
      'Lina Haddad',
      'Malik Osei',
      'Maya Brandt',
      'Omar Said',
      'Sara Lindqvist',
    ]);
  });

  it('shows the private one-on-one to who was in it, and to nobody else', async () => {
    expect(await privateWordsSeenBy('Omar')).not.toHaveLength(0);
    expect(await privateWordsSeenBy('Sara')).not.toHaveLength(0);
    expect(await privateWordsSeenBy('Lina')).toEqual([]);
    expect(await privateWordsSeenBy('Maya')).toEqual([]);
  });
});
