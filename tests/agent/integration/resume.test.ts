import { createAgent, defineReadTool, type MayAsk, TOOLS } from '@eara/agent';
import { type AgentRequest, type ChatModel, LimitReached, type StepInput } from '@eara/core';
import { createMemoryReader } from '@eara/memory';
import { withAdmin } from '@support/db.ts';
import { type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { agentLog, agentOperations } from '@support/harnesses/workspace.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { type ScriptedStep, scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

// A run saved at every step: a retry under the same key carries on where it stopped.

const FACT = 'The launch moved to January 20.';
const MEETING = '2026-12-09, 10:00 to 10:30: Board review, with Omar Said.';

const issues = defineReadTool({
  name: 'issues',
  description: 'Open issues.',
  input: z.object({}),
  surfaces: ['chat'],
  run: async () => ({ receipts: [{ type: 'live', id: 'issue-1', text: FACT }] }),
});

const calendarDay = defineReadTool({
  name: 'calendar_day',
  description: 'A day.',
  input: z.object({}),
  surfaces: ['chat'],
  run: async () => ({ receipts: [{ type: 'calendar', id: '2026-12-09#0', text: MEETING }] }),
});

const ask = (key: string, overrides: Partial<AgentRequest> = {}): AgentRequest => ({
  scope: scopeOf(people.sara),
  surface: 'chat',
  origin: 'api',
  channelRef: null,
  question: 'When is the launch?',
  allowNoReply: false,
  requestKey: key,
  ...overrides,
});

const cite = (quote: string, answer: string) => [
  { name: 'answer', input: { citations: [{ ref: 'm1', quote }], answer, abstained: false } },
];

/** A scripted model whose `crashAt`-th call fails, as a provider outage would. */
function flaky(crashAt: number | null, ...steps: ScriptedStep[]) {
  const chat = scriptedChat(...steps);
  let calls = 0;
  const model: ChatModel = {
    version: chat.model.version,
    step: async (input) => {
      calls += 1;
      if (calls === crashAt) throw new Error('provider down');
      return chat.model.step(input);
    },
  };
  return { model, calls: () => calls };
}

function agentOver(h: ReadHarness, model: ChatModel, mayAsk?: MayAsk) {
  return createAgent({
    model,
    reader: createMemoryReader(h.readDeps),
    log: agentLog,
    operations: agentOperations,
    clock: h.deps.clock,
    ids: h.deps.ids,
    tools: [issues, calendarDay, ...TOOLS],
    ...(mayAsk === undefined ? {} : { mayAsk }),
  });
}

const runsWithKey = (key: string) =>
  withAdmin(async (client) => {
    const { rows } = await client.query(
      'SELECT id, status, outcome, state FROM agent_runs WHERE request_key = $1 ORDER BY created_at',
      [key],
    );
    return rows;
  });

describe('resuming a run', () => {
  it('a run that crashed mid-way resumes from its last checkpoint under the same key', async () => {
    const h = await readHarness();
    const chat = flaky(2, [{ name: 'issues', input: {} }], cite('January 20', 'January 20.'));
    const agent = agentOver(h, chat.model);

    await expect(agent.run(ask('k-crash'))).rejects.toThrow('provider down');
    const [crashed] = await runsWithKey('k-crash');
    expect(crashed).toMatchObject({ status: 'failed', outcome: null });
    expect(crashed?.state).not.toBeNull();

    const reply = await agent.run(ask('k-crash'));
    // The lookup isn't made again: only the step that crashed is.
    expect(chat.calls()).toBe(3);
    expect(reply).toMatchObject({ runId: crashed?.id, outcome: 'answered', answer: 'January 20.' });
    expect(await runsWithKey('k-crash')).toEqual([
      { id: crashed?.id, status: 'completed', outcome: 'answered', state: null },
    ]);
  });

  it('a retry of a question already let through is not refused', async () => {
    const h = await readHarness();
    const chat = flaky(1, cite('January 20', 'January 20.'));
    let asked = 0;
    const agent = agentOver(h, chat.model, async () => {
      asked += 1;
      if (asked > 1) throw new LimitReached('person');
    });

    await expect(agent.run(ask('k-limit'))).rejects.toThrow('provider down');
    expect(await agent.run(ask('k-limit'))).toMatchObject({ noReply: false });
    await expect(agent.run(ask('k-next'))).rejects.toMatchObject({ code: 'limit_reached' });
  });

  it('the same key after the run completed returns its reply without running again', async () => {
    const h = await readHarness();
    const chat = flaky(null, [{ name: 'issues', input: {} }], cite('January 20', 'January 20.'));
    const agent = agentOver(h, chat.model);

    const first = await agent.run(ask('k-done'));
    const again = await agent.run(ask('k-done'));
    expect(chat.calls()).toBe(2);
    expect(again).toMatchObject({
      runId: first.runId,
      answer: 'January 20.',
      outcome: 'answered',
      noReply: false,
      abstained: false,
    });
  });

  it('the same key after a calendar answer runs again', async () => {
    const h = await readHarness();
    const chat = flaky(
      null,
      [{ name: 'calendar_day', input: {} }],
      cite('Board review', 'At 10.'),
      [{ name: 'calendar_day', input: {} }],
      cite('Board review', 'At 10.'),
    );
    const agent = agentOver(h, chat.model);

    const first = await agent.run(ask('k-calendar'));
    const again = await agent.run(ask('k-calendar'));
    // Its answer was never saved, so there is nothing to give back but a new run.
    expect(again.runId).not.toBe(first.runId);
    expect(again.answer).toBe('At 10.');
  });

  it('once it read a calendar, a run keeps no state: a retry reads it again', async () => {
    const h = await readHarness();
    const chat = flaky(
      2,
      [{ name: 'calendar_day', input: {} }],
      [{ name: 'calendar_day', input: {} }],
      cite('Board review', 'The board review is at 10.'),
    );
    const agent = agentOver(h, chat.model);
    await expect(agent.run(ask('k-private'))).rejects.toThrow('provider down');
    const [crashed] = await runsWithKey('k-private');
    // Nothing it read, nor anything the model wrote after reading it.
    expect(crashed?.state).toBeNull();

    const reply = await agent.run(ask('k-private'));
    expect(reply.runId).not.toBe(crashed?.id);
    expect(reply.answer).toBe('The board review is at 10.');
    const saved = await withAdmin((client) =>
      client.query('SELECT answer, state FROM agent_runs WHERE request_key = $1', ['k-private']),
    );
    expect(saved.rows).toEqual([
      { answer: null, state: null },
      { answer: null, state: null },
    ]);
  });

  it('logs each transition in order', async () => {
    const h = await readHarness();
    const chat = flaky(null, [{ name: 'issues', input: {} }], cite('January 20', 'January 20.'));
    const reply = await agentOver(h, chat.model).run(ask('k-trace'));

    const moves = await withAdmin(async (client) => {
      const { rows } = await client.query(
        "SELECT input FROM agent_steps WHERE run_id = $1 AND kind = 'state' ORDER BY position",
        [reply.runId],
      );
      return rows.map((row) => `${row.input.from}→${row.input.to}`);
    });
    expect(moves).toEqual([
      'intake→step',
      'step→act',
      'act→evaluate',
      'evaluate→step',
      'step→finish',
      'finish→completed',
    ]);
  });

  it('a model step past its deadline ends the run out of budget, saying it does not know', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const h = await readHarness();
      let called: () => void = () => {};
      const nextCall = () =>
        new Promise<void>((resolve) => {
          called = resolve;
        });
      const hanging: ChatModel = {
        version: 'agent@fake',
        step: (input: StepInput) =>
          new Promise((_, reject) => {
            input.signal?.addEventListener('abort', () => reject(new Error('aborted')));
            called();
          }),
      };
      let waiting = nextCall();
      const running = agentOver(h, hanging).run(ask('k-late'));
      await waiting;
      waiting = nextCall();
      await vi.advanceTimersByTimeAsync(15_000);
      await waiting;
      await vi.advanceTimersByTimeAsync(5_000);

      expect(await running).toMatchObject({ outcome: 'budget_exhausted', abstained: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it('a run out of budget, asked again, still says it found nothing', async () => {
    const h = await readHarness();
    const chat = flaky(null, [{ name: 'issues', input: {} }]);
    const agent = agentOver(h, chat.model);

    const first = await agent.run(ask('k-spent'));
    expect(first).toMatchObject({ outcome: 'budget_exhausted', abstained: true });
    expect(await agent.run(ask('k-spent'))).toMatchObject({
      runId: first.runId,
      outcome: 'budget_exhausted',
      abstained: true,
    });
  });

  it('a run without a key, which nothing can resume, saves no state', async () => {
    const h = await readHarness();
    const chat = flaky(2, [{ name: 'issues', input: {} }], cite('January 20', 'January 20.'));
    const { requestKey: _, ...keyless } = ask('unused');
    await expect(
      agentOver(h, chat.model).run({ ...keyless, question: 'Keyless?' }),
    ).rejects.toThrow();

    const rows = await withAdmin((client) =>
      client.query("SELECT state FROM agent_runs WHERE question = 'Keyless?'"),
    );
    expect(rows.rows).toEqual([{ state: null }]);
  });
});
