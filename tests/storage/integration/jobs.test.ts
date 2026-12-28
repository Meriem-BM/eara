import { createPgJobQueue } from '@eara/storage';
import { createPgJobStore } from '@eara/storage/system';
import { openDatabases } from '@support/db.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// The job table end to end, as the API (app_user) and the worker (memory_worker)
// reach it: only through its functions.

const { owner, app, worker, close } = openDatabases();
const clear = async () => {
  await owner.deleteFrom('jobs').where('dedupe_key', 'like', 'jobs-test:%').execute();
  await sql`DELETE FROM dbos.workflow_status`.execute(owner);
};
beforeEach(clear);
afterAll(async () => {
  await clear();
  await close();
});

const store = createPgJobStore(worker);
// Long before any real job, so pruning removes only this file's.
const at = (minute: number) => new Date(Date.UTC(2026, 0, 14, 9, minute));
const a = testUuid(0x7701);
const b = testUuid(0x7702);

const email = (id: string, key: string) =>
  createPgJobQueue(app, { uuid: () => id }).enqueue(
    {
      kind: 'assistant_email',
      dedupeKey: `jobs-test:${key}`,
      workspaceId: null,
      payload: { emailId: key },
    },
    at(0),
  );
const row = (id: string) =>
  owner.selectFrom('jobs').selectAll().where('id', '=', id).executeTakeFirst();

describe('jobs', () => {
  it('queues an event and its run once, however often it is delivered', async () => {
    expect(await email(a, 'a')).toBe('queued');
    expect(await email(b, 'a')).toBe('duplicate');
    const { rows } = await sql`SELECT workflow_uuid FROM dbos.workflow_status`.execute(owner);
    expect(rows).toEqual([{ workflow_uuid: `${a}:1` }]);
  });

  it('keeps how far a job got, and forgets what it carried once it ends', async () => {
    await email(a, 'a');
    const workspace = await owner.selectFrom('workspaces').select('id').executeTakeFirst();
    await store.saveState(a, workspace?.id ?? null, { stage: 'remembered' }, at(1));
    expect(await store.open(a)).toEqual({
      id: a,
      kind: 'assistant_email',
      payload: { emailId: 'a' },
      state: { stage: 'remembered' },
    });

    await store.complete(a, at(2));
    expect(await row(a)).toMatchObject({ status: 'done', payload: {}, state: {} });
    expect(await store.open(a)).toBeNull();
    expect(await email(b, 'a')).toBe('duplicate');
  });

  it('sends an invitation again after one failed, but never another kind of job', async () => {
    const invite = (id: string) => {
      const scope = { workspaceId: testUuid(0x7711), personId: testUuid(0x7712) };
      const expiresAt = at(30).toISOString();
      const payload = { scope, email: 'bo@acme.test', code: 'code', expiresAt };
      return createPgJobQueue(app, { uuid: () => id }).enqueue(
        { kind: 'team_invitation', dedupeKey: 'jobs-test:invite', workspaceId: null, payload },
        at(0),
      );
    };
    await invite(a);
    expect(await invite(b)).toBe('duplicate');
    await store.fail(a, 'unavailable', at(1));
    expect(await invite(b)).toBe('queued');
    // The failure still counts, for the alerts and the day's limit.
    expect(await row(a)).toMatchObject({ status: 'failed', last_error: 'unavailable' });

    const c = testUuid(0x7703);
    await email(c, 'c');
    await store.fail(c, 'unavailable', at(1));
    expect(await email(testUuid(0x7704), 'c')).toBe('duplicate');
  });

  it('removes jobs nothing has touched for a while', async () => {
    await email(a, 'a');
    await email(b, 'b');
    await store.saveState(b, null, {}, at(5));
    await store.fail(a, 'invalid_input', at(1));
    expect(await store.prune(at(2))).toBe(1);
    expect(await row(a)).toBeUndefined();
    expect((await row(b))?.status).toBe('pending');
  });

  it('is closed to direct reads and writes by both roles', async () => {
    for (const role of [app, worker]) {
      await expect(sql`SELECT count(*) FROM jobs`.execute(role)).rejects.toThrow(
        /permission denied/,
      );
      await expect(sql`UPDATE jobs SET status = 'done'`.execute(role)).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(sql`SELECT * FROM app_open_job(${a})`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });
});
