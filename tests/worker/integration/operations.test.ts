import { type BookedEvent, EaraError } from '@eara/core';
import {
  createDatabase,
  createPgAgentLog,
  createPgAgentOperations,
  type Database,
} from '@eara/storage';
import { createPgOperationReconcile } from '@storage/system.ts';
import { testEnv } from '@support/db.ts';
import { removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { fixedClock, testUuid } from '@support/mocks/runtime.ts';
import { calendarFinder, githubFinders, reconcileOperations } from '@worker/schedule/operations.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A change whose call was cut off stays executing: the provider is asked what came of it.

let app: Database;
let worker: Database;

beforeAll(async () => {
  await seedFixtures();
  app = createDatabase(testEnv.DATABASE_URL, { maxConnections: 2 });
  worker = createDatabase(testEnv.DATABASE_WORKER_URL, { maxConnections: 1 });
});

afterAll(async () => {
  await app.destroy();
  await worker.destroy();
  await removeFixtures();
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 15, 10, minute));

async function executing(runN: number, opN: number) {
  const runId = testUuid(runN);
  const id = testUuid(opN);
  const ops = createPgAgentOperations(app);
  await createPgAgentLog(app).startRun(scopes.sara, {
    id: runId,
    surface: 'chat',
    origin: 'telegram',
    channelRef: 'chat-reconcile',
    question: 'Book it',
    model: 'agent@test',
    createdAt: at(0),
    requestKey: null,
  });
  await ops.propose(scopes.sara, {
    id,
    runId,
    tool: 'book_meeting',
    input: { title: 'Pricing review' },
    description: 'Book "Pricing review".',
    createdAt: at(0),
    expiresAt: at(60),
  });
  await ops.decide(scopes.sara, id, 'approved', at(1));
  await ops.begin(scopes.sara, id, at(1));
  return id;
}

describe('reconciling operations', () => {
  it('reconciles an operation left executing', async () => {
    const booked = await executing(7301, 7302);
    const missing = await executing(7303, 7304);
    const unknown = await executing(7305, 7306);
    const refused = await executing(7307, 7308);
    const broken = await executing(7309, 7310);
    const mine = new Set([refused, broken, booked, missing, unknown]);
    const event: BookedEvent = {
      id: booked.replaceAll('-', ''),
      start: at(90).toISOString(),
      end: at(120).toISOString(),
      attendees: [],
    };
    const reconcile = createPgOperationReconcile(worker);
    const result = await reconcileOperations({
      // Other tests' operations may be stuck too: only these are this test's.
      reconcile: {
        stuck: async (before) => (await reconcile.stuck(before)).filter((op) => mine.has(op.id)),
      },
      operations: createPgAgentOperations(app),
      finders: {
        book_meeting: calendarFinder({
          findByKey: async (_scope, key) => {
            if (key === unknown) throw new EaraError('unavailable', 'Google is down');
            // The sign-in was taken back on Google's side. Then a lookup Google refused.
            if (key === refused) throw new EaraError('forbidden', 'Google refused the sign-in');
            if (key === broken) throw new EaraError('channel_unavailable', 'Google said 400');
            return key === booked ? event : null;
          },
        }),
      },
      clock: fixedClock(at(10)),
    });
    expect(result).toEqual({ applied: 1, failed: 2, left: 2 });
    const ops = createPgAgentOperations(app);
    expect(await ops.get(scopes.sara, booked)).toMatchObject({
      status: 'applied',
      receipt: { receipts: [{ type: 'calendar', id: event.id }] },
    });
    expect(await ops.get(scopes.sara, missing)).toMatchObject({ status: 'failed' });
    expect(await ops.get(scopes.sara, unknown)).toMatchObject({ status: 'executing' });
    expect(await ops.get(scopes.sara, refused)).toMatchObject({ status: 'failed' });
    expect(await ops.get(scopes.sara, broken)).toMatchObject({ status: 'executing' });
  });

  it('looks on GitHub for exactly what the asker said yes to, since then', async () => {
    const change = { kind: 'comment', repo: 'acme/shop', number: 7, body: 'Fixed in main.' };
    const looked: unknown[] = [];
    const operation = {
      id: testUuid(2),
      runId: testUuid(1),
      tool: 'comment_on_github',
      input: change,
      description: '',
      status: 'executing' as const,
      receipt: null,
      decidedAt: at(5),
      expiresAt: at(60),
    };
    const finders = githubFinders(
      { get: async () => operation },
      {
        find: async (_, wanted, since) => {
          looked.push(wanted, since);
          return 'https://github.test/c/1';
        },
      },
    );

    expect(await finders.comment_on_github?.(scopes.sara, operation.id)).toMatchObject({
      receipt: { receipts: [{ type: 'live', id: 'https://github.test/c/1' }] },
    });
    // A minute earlier, in case the clocks differ.
    expect(looked).toEqual([change, at(4)]);
  });
});
