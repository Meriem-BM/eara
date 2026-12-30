import type { AgentCheckpoint, AgentOutcome, AgentRunStart, Scope } from '@eara/core';
import { createDatabase, createPgAgentLog, type Database } from '@eara/storage';
import { createPgAgentRunExpiry, createPgSystemStore } from '@storage/system.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { ids, removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let app: Database;
let worker: Database;

beforeAll(async () => {
  await seedFixtures();
  app = createDatabase(testEnv.DATABASE_URL, { maxConnections: 1 });
  worker = createDatabase(testEnv.DATABASE_WORKER_URL, { maxConnections: 1 });
});

afterAll(async () => {
  await app.destroy();
  await worker.destroy();
  await removeFixtures();
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 13, 10, minute));

const start = (
  id: string,
  question: string,
  minute: number,
  requestKey: string | null = null,
): AgentRunStart => ({
  id,
  surface: 'chat',
  origin: 'telegram',
  channelRef: 'chat-1',
  question,
  model: 'agent@test',
  createdAt: at(minute),
  requestKey,
});

const end = (outcome: AgentOutcome | null, answer: string | null, minute: number) => ({
  status: outcome === null ? ('failed' as const) : ('completed' as const),
  outcome,
  answer,
  citations: [],
  steps: 2,
  inputTokens: 300,
  outputTokens: 40,
  costUsd: 0.001,
  latencyMs: 900,
  finishedAt: at(minute),
});

describe('agent log', () => {
  it("keeps a run and its steps, and gives back the asker's recent answered turns", async () => {
    const log = createPgAgentLog(app);
    const answered = testUuid(7001);
    const failed = testUuid(7002);

    await log.startRun(scopes.sara, start(answered, 'When is the launch?', 1));
    await log.addSteps(scopes.sara, answered, [
      {
        index: 0,
        kind: 'model',
        tool: null,
        input: null,
        receiptIds: [],
        errorCode: null,
        inputTokens: 300,
        outputTokens: 40,
        latencyMs: 700,
      },
      {
        index: 1,
        kind: 'tool',
        tool: 'search_memory',
        input: { query: 'launch' },
        receiptIds: [ids.sharedRecord],
        errorCode: null,
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: 200,
      },
    ]);
    await log.finishRun(scopes.sara, answered, end('answered', 'February 3.', 2));
    await log.startRun(scopes.sara, start(failed, 'And the budget?', 3));
    await log.finishRun(scopes.sara, failed, end(null, null, 4));
    const abstained = testUuid(7004);
    await log.startRun(scopes.sara, start(abstained, 'And the venue?', 5));
    await log.finishRun(scopes.sara, abstained, end('insufficient_evidence', "I don't know.", 6));
    // Part of what was asked is a turn too: the follow-up builds on it.
    const partial = testUuid(7005);
    await log.startRun(scopes.sara, start(partial, 'And who owns it?', 7));
    await log.finishRun(scopes.sara, partial, end('partial', 'Lina, for the date.', 8));

    const turns = await log.recentTurns(scopes.sara, { since: at(0), limit: 3 });
    expect(turns).toEqual([
      {
        question: 'And who owns it?',
        answer: 'Lina, for the date.',
        origin: 'telegram',
        channelRef: 'chat-1',
        at: at(7),
      },
      {
        question: 'When is the launch?',
        answer: 'February 3.',
        origin: 'telegram',
        channelRef: 'chat-1',
        at: at(1),
      },
    ]);
  });

  it('finds a run by the message its reply went out as, only for the person who asked', async () => {
    const log = createPgAgentLog(app);
    const run = testUuid(7003);
    const ref = 'slack:T1:C1:1733650000.0001';
    await log.startRun(scopes.sara, start(run, 'Who owns the rework?', 4));
    await log.finishRun(scopes.sara, run, end('answered', 'Omar.', 5));

    await log.recordReply(scopes.sara, run, ref);

    expect(await log.rateReply(scopes.sara, ref, false)).toBe(run);
    // Someone else reacting to Sara's answer, even in her workspace, finds nothing to rate.
    expect(await log.rateReply(scopes.lina, ref, true)).toBeNull();
    expect(await log.rateReply(scopes.sara, 'slack:T1:C1:other', true)).toBeNull();
  });

  const checkpoint = (minute: number): AgentCheckpoint => ({
    state: { phase: 'step', minute },
    version: 1,
    expiresAt: at(minute + 30),
  });
  const runStatus = async (scope: Scope, id: string) =>
    (await createPgAgentLog(app).findRun(scope, `key-${id}`))?.status;

  it('saves a checkpoint and finds the run by its key', async () => {
    const log = createPgAgentLog(app);
    const run = testUuid(7010);
    await log.startRun(scopes.sara, start(run, 'Book the review', 10, 'key-a'));
    await log.saveCheckpoint(scopes.sara, run, checkpoint(10));

    expect(await log.findRun(scopes.sara, 'key-a')).toEqual({
      id: run,
      status: 'running',
      outcome: null,
      answer: null,
      citations: [],
      checkpoint: checkpoint(10),
    });
    expect(await log.findRun(scopes.sara, 'key-other')).toBeNull();
    // Someone else in the workspace, with the same key, finds nothing.
    expect(await log.findRun(scopes.lina, 'key-a')).toBeNull();
  });

  it('finds the newest run with a key', async () => {
    const log = createPgAgentLog(app);
    await log.startRun(scopes.sara, start(testUuid(7011), 'q', 11, 'key-b'));
    await log.startRun(scopes.sara, start(testUuid(7012), 'q', 12, 'key-b'));
    expect((await log.findRun(scopes.sara, 'key-b'))?.id).toBe(testUuid(7012));
  });

  it('findRun ignores a run saved for other listeners', async () => {
    const log = createPgAgentLog(app);
    const room = { ...scopes.sara, listenerIds: [ids.sara, ids.lina].toSorted() };
    await log.startRun(room, start(testUuid(7013), 'q', 13, 'key-c'));
    expect(await log.findRun(scopes.sara, 'key-c')).toBeNull();
    expect((await log.findRun(room, 'key-c'))?.id).toBe(testUuid(7013));
  });

  it('a completed run drops its state; a failed or waiting one keeps it', async () => {
    const log = createPgAgentLog(app);
    const done = testUuid(7014);
    const failed = testUuid(7015);
    const waiting = testUuid(7019);
    for (const [run, key] of [
      [done, 'key-d'],
      [failed, 'key-e'],
      [waiting, 'key-w'],
    ] as const) {
      await log.startRun(scopes.sara, start(run, 'q', 14, key));
      await log.saveCheckpoint(scopes.sara, run, checkpoint(14));
    }
    await log.finishRun(scopes.sara, done, end('answered', 'Done.', 15));
    await log.finishRun(scopes.sara, failed, end(null, null, 15));
    await log.finishRun(scopes.sara, waiting, {
      ...end('escalated', 'Say "try again".', 15),
      status: 'waiting_for_input',
    });
    expect(await log.findRun(scopes.sara, 'key-w')).toMatchObject({
      status: 'waiting_for_input',
      outcome: 'escalated',
      checkpoint: checkpoint(14),
    });

    expect(await log.findRun(scopes.sara, 'key-d')).toMatchObject({
      status: 'completed',
      outcome: 'answered',
      answer: 'Done.',
      checkpoint: null,
    });
    expect(await log.findRun(scopes.sara, 'key-e')).toMatchObject({
      status: 'failed',
      outcome: null,
      checkpoint: checkpoint(14),
    });
  });

  it("finds the asker's paused run in that conversation, and no one else's", async () => {
    const log = createPgAgentLog(app);
    const [paused, done, linas, old] = [
      testUuid(7030),
      testUuid(7031),
      testUuid(7032),
      testUuid(7033),
    ];
    const wait = {
      ...end('escalated', 'Say "try again".', 51),
      status: 'waiting_for_input' as const,
    };
    await log.startRun(scopes.sara, start(old, 'Older', 1));
    await log.finishRun(scopes.sara, old, wait);
    await log.startRun(scopes.sara, start(done, 'Done', 45));
    await log.finishRun(scopes.sara, done, end('answered', 'Yes.', 46));
    await log.startRun(scopes.sara, start(paused, 'When is the launch?', 50));
    await log.saveCheckpoint(scopes.sara, paused, checkpoint(50));
    await log.finishRun(scopes.sara, paused, wait);
    await log.startRun(scopes.lina, start(linas, 'Lina asks', 54));
    await log.finishRun(scopes.lina, linas, wait);

    expect(await log.findPaused(scopes.sara, 'chat-1', at(10))).toMatchObject({
      id: paused,
      status: 'waiting_for_input',
      question: 'When is the launch?',
      checkpoint: checkpoint(50),
    });
    expect(await log.findPaused(scopes.sara, 'chat-2', at(10))).toBeNull();
    expect(await log.findPaused(scopes.sara, 'chat-1', at(55))).toBeNull();
    expect((await log.findPaused(scopes.lina, 'chat-1', at(10)))?.id).toBe(linas);
  });

  it('something they said no to is still an earlier turn, so "at 4 then" has a meaning', async () => {
    const log = createPgAgentLog(app);
    const run = testUuid(7050);
    await log.startRun(scopes.sara, start(run, 'Book the review at 3', 70));
    await log.finishRun(scopes.sara, run, end('declined', "I'll leave it.", 71));
    expect(await log.recentTurns(scopes.sara, { since: at(70), limit: 3 })).toMatchObject([
      { question: 'Book the review at 3', answer: "I'll leave it." },
    ]);
  });

  it('runs holding state expire: past their expiry everywhere, or all of a workspace', async () => {
    const log = createPgAgentLog(app);
    const [stale, fresh, other] = [testUuid(7016), testUuid(7017), testUuid(7018)];
    for (const [scope, run, minute] of [
      [scopes.sara, stale, 0],
      [scopes.sara, fresh, 40],
      [scopes.saraInOtherWorkspace, other, 0],
    ] as const) {
      await log.startRun(scope, start(run, 'q', minute, `key-${run}`));
      await log.saveCheckpoint(scope, run, checkpoint(minute));
    }

    // Expiry at minute 30 has passed for the stale runs, not for the fresh one.
    expect(await createPgAgentRunExpiry(worker).expireBefore(at(35))).toBeGreaterThanOrEqual(2);
    expect(await runStatus(scopes.sara, stale)).toBe('expired');
    expect(await runStatus(scopes.saraInOtherWorkspace, other)).toBe('expired');
    expect(await runStatus(scopes.sara, fresh)).toBe('running');

    await createPgSystemStore(worker).withSystemScope(ids.workspace, (tx) => tx.expireAgentRuns());
    expect(await createPgAgentLog(app).findRun(scopes.sara, `key-${fresh}`)).toMatchObject({
      status: 'expired',
      checkpoint: null,
    });
    // A run still going when its thread was deleted can't write its state back.
    expect(await log.saveCheckpoint(scopes.sara, fresh, checkpoint(41))).toBe(false);
    expect(await createPgAgentLog(app).findRun(scopes.sara, `key-${fresh}`)).toMatchObject({
      status: 'expired',
      checkpoint: null,
    });
  });

  it('keeps no words of a run that ends after what it read was forgotten', async () => {
    const log = createPgAgentLog(app);
    const run = testUuid(7040);
    await log.startRun(scopes.sara, start(run, 'What is the budget?', 60, 'key-f'));
    await log.saveCheckpoint(scopes.sara, run, {
      ...checkpoint(60),
      state: { read: [ids.sharedRecord] },
    });
    await createPgSystemStore(worker).withSystemScope(ids.workspace, (tx) =>
      tx.forgetInRuns({ itemIds: [ids.sharedRecord], personId: ids.sara, words: [] }),
    );

    await log.addSteps(scopes.sara, run, [
      {
        index: 0,
        kind: 'tool',
        tool: 'search_memory',
        input: { query: 'budget' },
        receiptIds: [ids.sharedRecord],
        errorCode: null,
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: 200,
      },
    ]);
    await log.finishRun(scopes.sara, run, end('answered', 'It is 90k.', 61));

    expect(await log.findRun(scopes.sara, 'key-f')).toMatchObject({
      status: 'expired',
      answer: null,
    });
    expect(await log.recentTurns(scopes.sara, { since: at(60), limit: 3 })).toEqual([]);
    const steps = await withAdmin((client) =>
      client.query('SELECT 1 FROM agent_steps WHERE run_id = $1', [run]),
    );
    expect(steps.rowCount).toBe(0);
  });
});
