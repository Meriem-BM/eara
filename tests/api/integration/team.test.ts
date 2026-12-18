import {
  type Api,
  admin,
  app,
  closeDatabases,
  headers,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';

// The dashboard's Team and Channels: who works here, and what the asker linked.

const OTHER = '00000000-0000-4000-8000-00000004ffa0';
const OTHER_USER = '00000000-0000-4000-8000-00000004ffa1';

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  api = app();
});
afterEach(async () => {
  await admin.deleteFrom('workspaces').where('id', '=', OTHER).execute();
  await admin.deleteFrom('users').where('id', '=', OTHER_USER).execute();
});
afterAll(closeDatabases);

const get = async (path: string, as: string) =>
  (await api.request(path, { headers: await headers(as) })).json();

describe('/members', () => {
  it('lists the members of the asker’s company only, never contacts or other companies', async () => {
    await admin
      .insertInto('people')
      .values({ workspace_id: W, display_name: 'A customer who emailed' })
      .execute();
    await admin
      .insertInto('users')
      .values({ id: OTHER_USER, email: 'other@example.test' })
      .execute();
    await admin
      .insertInto('workspaces')
      .values({ id: OTHER, name: 'Elsewhere', owner_id: OTHER_USER })
      .execute();
    await admin
      .insertInto('people')
      .values({
        workspace_id: OTHER,
        user_id: OTHER_USER,
        role: 'owner',
        display_name: 'Not yours',
      })
      .execute();
    await admin
      .insertInto('identities')
      .values({ workspace_id: W, person_id: people.lina, kind: 'telegram', value: '4242' })
      .execute();

    const members = await get('/members', people.lina);

    expect(members.map((m: { name: string }) => m.name)).toEqual(['Sara Lindqvist', 'Lina Haddad']);
    expect(members[0]).toMatchObject({ role: 'owner', telegram: false, you: false });
    expect(members[1]).toMatchObject({ role: 'member', telegram: true, you: true });
  });
});

describe('/me/channels', () => {
  it('says what the asker linked, not what a teammate did', async () => {
    await admin
      .insertInto('identities')
      .values({ workspace_id: W, person_id: people.sara, kind: 'telegram', value: '777' })
      .execute();

    expect(await get('/me/channels', people.sara)).toEqual({ telegram: true, discord: false });
    expect(await get('/me/channels', people.lina)).toEqual({ telegram: false, discord: false });
  });

  it('says which channels this server has, and only the owner hears what is missing', async () => {
    const setup = await get('/channels/setup', people.sara);
    expect(setup.meetings).toEqual({ ready: false, missing: ['RECALL_API_KEY'] });
    expect(setup.slack).toEqual({ ready: true, missing: [] });
    expect((await get('/channels/setup', people.lina)).meetings).toEqual({
      ready: false,
      missing: [],
    });
  });
});
