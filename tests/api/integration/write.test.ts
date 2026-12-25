import { meeting, said } from '@support/fixtures/conversations.ts';
import {
  type Api,
  admin,
  app,
  closeDatabases,
  headers,
  ingest,
  models,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// The whole write path, end to end: meetings remembered as the worker does, deleted over
// HTTP, in Postgres as app_user and memory_worker, with RLS on. Only the models are fakes. Never skip these.

const del = async (api: Api, as: string, threadId: string) =>
  api.request(`/threads/${threadId}`, { method: 'DELETE', headers: await headers(as) });

const BOTH = [{ name: 'Sara Lindqvist' }, { name: 'Lina Haddad' }];
const SARA_ONLY = [{ name: 'Sara Lindqvist' }];
const shared = meeting(
  'weekly-11-12',
  BOTH,
  [['Sara Lindqvist', 'We launch on December 1.']],
  '2026-11-12T13:00:00Z',
);
const nextWeek = meeting(
  'weekly-11-19',
  BOTH,
  [['Sara Lindqvist', 'We moved the launch to January 20.']],
  '2026-11-19T13:00:00Z',
);
const oneOnOne = meeting(
  'sara-solo',
  SARA_ONLY,
  [['Sara Lindqvist', 'We launch on December 1.']],
  '2026-11-20T09:00:00Z',
);

const records = () =>
  admin
    .selectFrom('records')
    .select(['id', 'chain_id', 'version', 'valid_to', 'retracted_at', 'audience_set_id'])
    .where('workspace_id', '=', W)
    .orderBy('recorded_at')
    .orderBy('version')
    // Two meetings saved in the same millisecond still come back in the order they happened.
    .orderBy('valid_from')
    .execute();
const members = async (setId: string | undefined) =>
  (
    await admin
      .selectFrom('audience_set_members')
      .select('person_id')
      .where('set_id', '=', setId ?? '')
      .orderBy('person_id')
      .execute()
  ).map((row) => row.person_id);

beforeEach(async () => {
  await seedWorkspace();
  models.extracted = [
    said({ quote: 'We launch on December 1.', speaker: 'Sara Lindqvist' }),
    said({ quote: 'We moved the launch to January 20.', speaker: 'Sara Lindqvist' }),
  ];
});
afterAll(closeDatabases);

describe('write path against Postgres', () => {
  it('ingests a meeting once, with the record visible to its audience', async () => {
    app();
    const first = await ingest(people.sara, shared);
    const again = await ingest(people.lina, shared);

    expect(again.threadId).toBe(first.threadId);
    const [record, ...rest] = await records();
    expect(rest).toEqual([]);
    expect(await members(record?.audience_set_id)).toEqual([people.sara, people.lina].sort());
  });

  it("answers 404 when Lina deletes Sara's private meeting, and deletes nothing", async () => {
    const api = app();
    const { threadId } = await ingest(people.sara, oneOnOne);

    const response = await del(api, people.lina, threadId);

    expect(response.status).toBe(404);
    expect((await records()).map((record) => record.retracted_at)).toEqual([null]);
  });

  it('answers 403 when Lina deletes a meeting Sara spoke in, and deletes nothing', async () => {
    const api = app();
    const { threadId } = await ingest(people.sara, shared);

    const response = await del(api, people.lina, threadId);

    expect(response.status).toBe(403);
    expect((await records()).map((record) => record.retracted_at)).toEqual([null]);
  });

  it('supersede, then delete the newer meeting: the old decision is current again', async () => {
    const api = app();
    await ingest(people.sara, shared);
    models.resolve = (input) => ({
      result: 'supersedes',
      targetId: input.existing[0]?.id ?? '',
      reason: '',
    });
    const { threadId } = await ingest(people.sara, nextWeek);
    const [v1, v2] = await records();
    expect([v1?.chain_id === v2?.chain_id, v2?.version, v1?.valid_to !== null]).toEqual([
      true,
      2,
      true,
    ]);

    const response = await del(api, people.sara, threadId);

    expect(await response.json()).toEqual({ retracted: 1, kept: 0 });
    const [v1After, v2After] = await records();
    expect([v1After?.valid_to, v2After?.retracted_at !== null]).toEqual([null, true]);
  });

  it('a repeat in a private meeting hides nothing from Lina, and goes with that meeting', async () => {
    const api = app();
    await ingest(people.sara, shared);
    models.resolve = (input) => ({
      result: 'duplicate',
      targetId: input.existing[0]?.id ?? '',
      reason: '',
    });
    const { threadId } = await ingest(people.sara, oneOnOne);
    const [heard, repeated] = await records();
    expect(await members(heard?.audience_set_id)).toEqual([people.sara, people.lina].sort());
    expect(await members(repeated?.audience_set_id)).toEqual([people.sara]);

    const response = await del(api, people.sara, threadId);

    expect(await response.json()).toEqual({ retracted: 1, kept: 0 });
    expect((await records()).map((record) => record.retracted_at !== null)).toEqual([false, true]);
  });

  it('appends a fresh version after deleting the previous replacement', async () => {
    const api = app();
    await ingest(people.sara, shared);
    models.resolve = (input) => ({
      result: 'supersedes',
      targetId: input.existing[0]?.id ?? '',
      reason: 'changed',
    });
    const { threadId } = await ingest(people.sara, nextWeek);
    expect((await del(api, people.sara, threadId)).status).toBe(200);

    await ingest(people.sara, { ...nextWeek, externalId: 'weekly-11-26' });

    const versions = await records();
    expect(versions.map((record) => record.version)).toEqual([1, 2, 3]);
    expect(new Set(versions.map((record) => record.chain_id)).size).toBe(1);
    expect(
      versions
        .filter((record) => record.retracted_at === null && record.valid_to === null)
        .map((record) => record.version),
    ).toEqual([3]);
  });
});
