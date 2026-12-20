import type { AgentRunEnd, AgentRunStart } from '@eara/core';
import { createAgentLog, createDatabase, type Database } from '@eara/storage';
import { testEnv } from '@support/db.ts';
import { ids, removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let app: Database;

beforeAll(async () => {
  await seedFixtures();
  app = createDatabase(testEnv.DATABASE_URL, { maxConnections: 1 });
});

afterAll(async () => {
  await app.destroy();
  await removeFixtures();
});

const at = (minute: number) => new Date(Date.UTC(2026, 11, 13, 10, minute));

const start = (id: string, question: string, minute: number): AgentRunStart => ({
  id,
  surface: 'chat',
  origin: 'telegram',
  channelRef: 'chat-1',
  question,
  model: 'agent@test',
  createdAt: at(minute),
});

const end = (status: AgentRunEnd['status'], answer: string | null, minute: number) => ({
  status,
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
    const log = createAgentLog(app);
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
    await log.finishRun(scopes.sara, failed, end('failed', null, 4));

    const turns = await log.recentTurns(scopes.sara, { since: at(0), limit: 3 });
    expect(turns).toEqual([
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
    const log = createAgentLog(app);
    const run = testUuid(7003);
    const ref = 'slack:T1:C1:1733650000.0001';
    await log.startRun(scopes.sara, start(run, 'Who owns the rework?', 4));
    await log.finishRun(scopes.sara, run, end('answered', 'Omar.', 5));

    await log.recordReply(scopes.sara, run, ref);

    expect(await log.runForReply(scopes.sara, ref)).toBe(run);
    // Someone else reacting to Sara's answer, even in her workspace, finds nothing to rate.
    expect(await log.runForReply(scopes.lina, ref)).toBeNull();
    expect(await log.runForReply(scopes.sara, 'slack:T1:C1:other')).toBeNull();
  });
});
