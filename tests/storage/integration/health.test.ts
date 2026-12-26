import { createPgJobQueue, createPgModelUsage } from '@eara/storage';
import { createPgHealthStore, createPgJobStore } from '@eara/storage/system';
import { openDatabases } from '@support/db.ts';
import { ids, removeFixtures, seedFixtures } from '@support/fixtures/rls.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { sql } from 'kysely';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

// What alerts are built from: numbers and codes across every company, never what was said.

const { owner, app, worker, close } = openDatabases();
const health = createPgHealthStore(worker);
// Before anything other tests leave behind, and a day no other test spends on.
const LONG_AGO = new Date('2020-01-01T00:00:00Z');
const TODAY = new Date('2031-05-06T12:00:00Z');
const waiting = testUuid(0x7a01);
const failed = testUuid(0x7a02);

const clear = async () => {
  await owner.deleteFrom('jobs').where('id', 'in', [waiting, failed]).execute();
  await sql`DELETE FROM dbos.workflow_status`.execute(owner);
  await sql`DELETE FROM model_usage WHERE day = '2031-05-06'`.execute(owner);
};
beforeAll(async () => {
  await seedFixtures();
  await clear();
});
afterAll(async () => {
  await clear();
  await removeFixtures();
  await close();
});

const queue = (id: string) =>
  createPgJobQueue(app, { uuid: () => id }).enqueue(
    {
      kind: 'assistant_email',
      dedupeKey: `health:${id}`,
      workspaceId: null,
      payload: { emailId: 'e' },
    },
    LONG_AGO,
  );

it('finds the oldest job and message that wait, and the jobs that failed since', async () => {
  await queue(waiting);
  await queue(failed);
  await createPgJobStore(worker).fail(failed, 'invalid_input', TODAY);
  await owner
    .updateTable('inbound_messages')
    .set({ received_at: LONG_AGO })
    .where('id', '=', ids.inbound)
    .execute();

  expect(await health.read(TODAY)).toMatchObject({ oldestJob: LONG_AGO, oldestMessage: LONG_AGO });
  const before = new Date(TODAY.getTime() - 60_000);
  expect(await health.failedJobs(before, TODAY)).toEqual([
    { kind: 'assistant_email', error: 'invalid_input', count: 1 },
  ]);
  expect(await health.failedJobs(TODAY, new Date(TODAY.getTime() + 1))).toEqual([]);
});

it("adds up the day's model calls, their cost and the ones that failed", async () => {
  const onError = vi.fn();
  const usage = createPgModelUsage(app, { now: () => TODAY }, onError);
  const { modelFailures } = await health.read(TODAY);
  const call = { task: 'extract', model: 'openai:test' };
  usage.recordModelCall({ ...call, costUsd: 0.25 });
  usage.recordModelCall({ ...call, costUsd: 0.5 });
  usage.recordModelCall(call);
  usage.recordModelFailure(call);
  await vi.waitFor(async () => {
    expect(await health.read(TODAY)).toMatchObject({
      costToday: 0.75,
      unpricedToday: 1,
      modelFailures: modelFailures + 1,
    });
  });
  expect(onError).not.toHaveBeenCalled();
});

it('counts how recent answers went, and the 👎 they got', async () => {
  const run = {
    workspace_id: ids.workspace,
    person_id: ids.sara,
    surface: 'chat',
    origin: 'slack',
    question: 'q',
    model: 'm',
    created_at: new Date(TODAY.getTime() - 60_000),
  };
  await owner
    .insertInto('agent_runs')
    .values([
      { ...run, id: testUuid(0x7a11), status: 'failed', latency_ms: 40_000 },
      { ...run, id: testUuid(0x7a12), status: 'completed', latency_ms: 900, helpful: false },
    ])
    .execute();

  expect(await health.read(TODAY)).toMatchObject({
    answers: 2,
    failedAnswers: 1,
    slowAnswers: 1,
    unhelpful: 1,
  });
});

it('keeps the totals from the app itself', async () => {
  await expect(sql`SELECT * FROM model_usage`.execute(app)).rejects.toThrow('permission denied');
});
