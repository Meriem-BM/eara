import type { AgentRunStart } from '@eara/core';
import {
  createDatabase,
  createPgAgentLog,
  createPgAgentOperations,
  type Database,
} from '@eara/storage';
import { createPgOperationReconcile } from '@storage/system.ts';
import { testEnv } from '@support/db.ts';
import { ids, removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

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

const at = (minute: number) => new Date(Date.UTC(2026, 11, 14, 10, minute));

const start = (id: string): AgentRunStart => ({
  id,
  surface: 'chat',
  origin: 'telegram',
  channelRef: 'chat-ops',
  question: 'Book it',
  model: 'agent@test',
  createdAt: at(0),
  requestKey: null,
});

async function proposed(runN: number, opN: number) {
  const runId = testUuid(runN);
  const id = testUuid(opN);
  await createPgAgentLog(app).startRun(scopes.sara, start(runId));
  await createPgAgentOperations(app).propose(scopes.sara, {
    id,
    runId,
    tool: 'book_meeting',
    input: { title: 'Pricing review' },
    description: 'Book "Pricing review".',
    createdAt: at(0),
    expiresAt: at(30),
  });
  return id;
}

describe('agent operations', () => {
  it('an operation is decided once, and begun by one caller only', async () => {
    const ops = createPgAgentOperations(app);
    const id = await proposed(7201, 7202);
    expect(await ops.decide(scopes.sara, id, 'approved', at(1))).toBe(true);
    expect(await ops.decide(scopes.sara, id, 'declined', at(2))).toBe(false);
    const begun = await Promise.all([
      ops.begin(scopes.sara, id, at(3)),
      ops.begin(scopes.sara, id, at(3)),
    ]);
    expect(begun.filter(Boolean)).toHaveLength(1);
    await ops.settle(scopes.sara, id, { status: 'applied', receipt: { eventId: 'e1' } }, at(4));
    expect(await ops.get(scopes.sara, id)).toMatchObject({
      status: 'applied',
      receipt: { eventId: 'e1' },
      input: { title: 'Pricing review' },
    });
  });

  it("an expired proposal can't be approved", async () => {
    const id = await proposed(7203, 7204);
    expect(await createPgAgentOperations(app).decide(scopes.sara, id, 'approved', at(31))).toBe(
      false,
    );
  });

  it('stuck lists what was left executing', async () => {
    const ops = createPgAgentOperations(app);
    const left = await proposed(7205, 7206);
    const done = await proposed(7207, 7208);
    for (const id of [left, done]) {
      await ops.decide(scopes.sara, id, 'approved', at(0));
      await ops.begin(scopes.sara, id, at(0));
    }
    await ops.settle(scopes.sara, done, { status: 'failed', receipt: null }, at(1));
    const stuck = await createPgOperationReconcile(worker).stuck(at(10));
    expect(stuck).toContainEqual({
      id: left,
      workspaceId: ids.workspace,
      personId: ids.sara,
      tool: 'book_meeting',
    });
    expect(stuck.map((op) => op.id)).not.toContain(done);
  });

  it("another member neither reads nor decides someone else's operation", async () => {
    const id = await proposed(7209, 7210);
    const ops = createPgAgentOperations(app);
    expect(await ops.get(scopes.lina, id)).toBeNull();
    expect(await ops.decide(scopes.lina, id, 'approved', at(1))).toBe(false);
    expect((await ops.get(scopes.sara, id))?.status).toBe('proposed');
  });
});
