import type { ClaimedJob } from '@eara/core';
import { createPgJobQueue } from '@eara/storage';
import { createPgJobStore } from '@eara/storage/system';
import { openDatabases } from '@support/db.ts';
import { sequentialIds } from '@support/mocks/runtime.ts';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// The job table end to end, as the API (app_user) and the worker (memory_worker)
// reach it: only through its functions.

const { owner, app, worker, close } = openDatabases();
afterAll(async () => {
  await owner.deleteFrom('jobs').where('dedupe_key', 'like', 'jobs-test:%').execute();
  await close();
});
beforeEach(async () => {
  await owner.deleteFrom('jobs').where('dedupe_key', 'like', 'jobs-test:%').execute();
});

const queue = createPgJobQueue(app, sequentialIds(0x7700_0));
const store = createPgJobStore(worker);
// Long before any real job, so a claim sees only this file's.
const at = (minute: number) => new Date(Date.UTC(2026, 0, 14, 9, minute));
const LEASE = 10 * 60_000;

const email = (key: string, minute = 0) =>
  queue.enqueue(
    {
      kind: 'assistant_email',
      dedupeKey: `jobs-test:${key}`,
      workspaceId: null,
      payload: { emailId: key },
    },
    at(minute),
  );
const row = (key: string) =>
  owner
    .selectFrom('jobs')
    .selectAll()
    .where('dedupe_key', '=', `jobs-test:${key}`)
    .executeTakeFirstOrThrow();

function held(job: ClaimedJob | undefined): ClaimedJob {
  if (job === undefined) throw new Error('no job was claimed');
  return job;
}

describe('jobs', () => {
  it('queues an event once, however often it is delivered', async () => {
    expect(await email('a')).toBe('queued');
    expect(await email('a')).toBe('duplicate');
  });

  it('gives a due job to one worker, and takes it back when its run dies', async () => {
    await email('a');
    const [first] = await store.claim(['assistant_email'], at(1), 10, LEASE);
    expect(first).toMatchObject({
      kind: 'assistant_email',
      payload: { emailId: 'a' },
      state: {},
      attempts: 1,
    });
    expect(await store.claim(['assistant_email'], at(2), 10, LEASE)).toEqual([]);
    // The lease ran out: the run died; another worker takes it.
    const [again] = await store.claim(['assistant_email'], at(12), 10, LEASE);
    expect(again).toMatchObject({ id: first?.id, attempts: 2 });
  });

  it('a worker whose lease ran out can no longer change the job another one holds', async () => {
    await email('a');
    const slow = held((await store.claim(['assistant_email'], at(1), 10, LEASE))[0]);
    const other = held((await store.claim(['assistant_email'], at(12), 10, LEASE))[0]);

    expect(await store.saveState(slow, null, { stage: 'old' }, at(13))).toBe(false);
    await store.complete(slow, at(13));
    await store.retry(slow, at(13), 'channel_unavailable', at(13));
    await store.fail(slow, 'invalid_input', at(13));
    expect(await row('a')).toMatchObject({ status: 'running', state: {}, attempts: 2 });

    expect(await store.saveState(other, null, { stage: 'new' }, at(14))).toBe(true);
    await store.complete(other, at(14));
    expect((await row('a')).status).toBe('done');
  });

  it('claims only the kinds asked for, and only once due', async () => {
    await email('a');
    expect(await store.claim(['briefing'], at(1), 10, LEASE)).toEqual([]);
    const [job] = await store.claim(['assistant_email'], at(1), 10, LEASE);
    await store.retry(held(job), at(30), 'channel_unavailable', at(1));
    expect(await store.claim(['assistant_email'], at(29), 10, LEASE)).toEqual([]);
    expect(await store.claim(['assistant_email'], at(30), 10, LEASE)).toHaveLength(1);
    expect((await row('a')).last_error).toBe('channel_unavailable');
  });

  it('resumes from saved state, and forgets what it carried once settled', async () => {
    await email('a');
    const [job] = await store.claim(['assistant_email'], at(1), 10, LEASE);
    const workspace = await owner.selectFrom('workspaces').select('id').executeTakeFirst();
    await store.saveState(held(job), workspace?.id ?? null, { stage: 'remembered' }, at(1));
    await store.retry(held(job), at(2), 'model_output_invalid', at(1));
    const [resumed] = await store.claim(['assistant_email'], at(2), 10, LEASE);
    expect(resumed?.state).toEqual({ stage: 'remembered' });

    await store.complete(held(resumed), at(3));
    expect(await row('a')).toMatchObject({ status: 'done', payload: {}, state: {} });
    expect(await email('a')).toBe('duplicate');
  });

  it('removes settled jobs after a while, never pending ones', async () => {
    await email('done');
    await email('waiting');
    const claimed = await store.claim(['assistant_email'], at(1), 1, LEASE);
    await store.fail(held(claimed[0]), 'invalid_input', at(1));
    expect(await store.prune(at(2))).toBe(1);
    expect((await row('waiting')).status).toBe('pending');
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
    await expect(
      sql`SELECT * FROM app_claim_jobs(ARRAY['assistant_email'], now(), 1, '1 minute')`.execute(
        app,
      ),
    ).rejects.toThrow(/permission denied/);
  });
});
