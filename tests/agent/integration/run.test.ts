import { defineActionTool, defineReadTool } from '@eara/agent';
import { EaraError } from '@eara/core';
import { withAdmin } from '@support/db.ts';
import {
  agentOn,
  agentWith,
  answering,
  ask,
  lastToolResults,
  loggedRun,
  lookUp,
  watched,
} from '@support/harnesses/agent.ts';
import { launchMovedWithoutLina, readHarness } from '@support/harnesses/read.ts';
import { people, workspaceId } from '@support/harnesses/write.ts';
import { scriptedChat } from '@support/mocks/models.ts';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

// The loop end to end: what runs, in what order, and how a run ends.

const MOVED = 'We moved the launch to January 20.';

const broken = defineReadTool({
  name: 'broken',
  description: 'Always fails.',
  input: z.object({}),
  surfaces: ['chat'],
  run: async () => {
    throw new Error('db down');
  },
});

const notAllowed = defineReadTool({
  name: 'not_allowed',
  description: 'Refuses, as a tool does for a ref it never returned.',
  input: z.object({}),
  surfaces: ['chat'],
  run: async () => {
    throw new EaraError('not_found', 'no such ref');
  },
});

/** A read that never comes back, as a stuck calendar call; says when it was called. */
let stuckCalled: () => void = () => {};
const stuck = defineReadTool({
  name: 'stuck',
  description: 'Never returns.',
  input: z.object({}),
  surfaces: ['chat'],
  run: () => {
    stuckCalled();
    return new Promise(() => {});
  },
});

describe('the agent loop', () => {
  it('assigns refs and logs parallel calls in request order even when the second finishes first', async () => {
    const h = await readHarness();
    const completed: string[] = [];
    const lookup = defineReadTool({
      name: 'lookup',
      description: 'Return a live item.',
      input: z.object({ key: z.string() }),
      surfaces: ['chat'],
      run: async (_, { key }) => {
        if (key === 'first') await Promise.resolve();
        completed.push(key);
        return { receipts: [{ type: 'live', id: key, text: key }] };
      },
    });
    const chat = scriptedChat(
      ['first', 'second'].map((key) => ({ name: 'lookup', input: { key } })),
      [
        {
          name: 'answer',
          input: { citations: [{ ref: 'm1', quote: 'first' }], answer: 'first', abstained: false },
        },
      ],
    );
    const { telemetry, runs } = watched();
    const agent = agentOn(h, chat.model, {
      tools: [lookup],
      telemetry,
    });

    expect(await agent.run(ask('Which came first?'))).toMatchObject({
      answer: 'first',
      abstained: false,
    });
    expect(completed).toEqual(['second', 'first']);
    expect(runs[0]?.steps.filter((step) => step.kind === 'tool').map((step) => step.input)).toEqual(
      [{ key: 'first' }, { key: 'second' }],
    );
  });

  it('marks a run failed when checking a citation fails', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { agent, reader } = agentWith(
      h,
      [],
      [{ name: 'look_up', input: { query: 'launch' } }],
      answering(MOVED),
    );
    vi.spyOn(reader, 'cite').mockRejectedValueOnce(new Error('citation lookup failed'));

    await expect(agent.run(ask('Launch?'))).rejects.toThrow('citation lookup failed');
    const runs = await withAdmin((client) =>
      client.query('SELECT status, outcome, steps FROM agent_runs WHERE workspace_id = $1', [
        workspaceId,
      ]),
    );
    expect(runs.rows).toEqual([{ status: 'failed', outcome: null, steps: 2 }]);
  });

  it('searches, then answers with a citation checked against what the search returned', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { agent } = agentWith(
      h,
      [],
      [{ name: 'look_up', input: { query: 'launch' } }],
      answering(MOVED),
    );

    const reply = await agent.run(ask('When do we launch?'));

    expect(reply).toMatchObject({ answer: 'January 20.', abstained: false });
    expect(reply.citations.map((citation) => citation.quote)).toEqual([MOVED]);
    expect(await loggedRun(reply.runId)).toEqual({
      run: { status: 'completed', outcome: 'answered', steps: 2 },
      steps: [
        { kind: 'model', tool: null, error_code: null },
        { kind: 'tool', tool: 'look_up', error_code: null },
        { kind: 'model', tool: null, error_code: null },
      ],
    });
  });

  it('at the step limit the last step may only answer, and the run still ends', async () => {
    const h = await readHarness();
    let found = 0;
    // Something new at every step, so the run never stalls before its last step.
    const news = defineReadTool({
      name: 'news',
      description: 'The latest.',
      input: z.object({ page: z.number() }),
      surfaces: ['chat'],
      run: async () => {
        found += 1;
        return { receipts: [{ type: 'live', id: `news-${found}`, text: `Item ${found}.` }] };
      },
    });
    const chat = scriptedChat((input) => [
      { name: 'news', input: { page: input.messages.length } },
    ]);
    const agent = agentOn(h, chat.model, {
      tools: [news],
    });
    const { inputs } = chat;

    const reply = await agent.run(ask('When do we launch?'));

    expect(inputs).toHaveLength(6);
    expect(inputs[4]?.only).toBeUndefined();
    expect(inputs[5]?.only).toEqual(['answer']);
    expect(reply.abstained).toBe(true);
    expect((await loggedRun(reply.runId)).run).toEqual({
      status: 'completed',
      outcome: 'budget_exhausted',
      steps: 6,
    });
  });

  it("runs a step's reads together and answers bad input or a refusal with an error result", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const { agent, inputs } = agentWith(
      h,
      [notAllowed],
      [
        { name: 'look_up', input: { query: 'launch' } },
        { name: 'look_up', input: { query: 'pricing' } },
        { name: 'look_up', input: {} },
        { name: 'not_allowed', input: {} },
        { name: 'no_such_tool', input: {} },
      ],
      answering(MOVED),
    );

    const reply = await agent.run(ask('When do we launch?'));

    const results = lastToolResults(inputs[1]);
    expect(results.map((result) => result.isError)).toEqual([false, false, true, true, true]);
    expect(results[3]?.output).toContain('not_found');
    expect(results[4]?.output).toContain('too_many_calls');
    expect(reply.abstained).toBe(false);
  });

  it('fails the run on an unexpected tool error, without showing it to the model', async () => {
    const h = await readHarness();
    const { agent, inputs } = agentWith(
      h,
      [broken],
      [
        { name: 'broken', input: {} },
        { name: 'look_up', input: { query: 'launch' } },
      ],
    );
    const runs = await withAdmin((client) =>
      client.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM agent_runs WHERE workspace_id = $1',
        [workspaceId],
      ),
    );

    await expect(agent.run(ask('Anything?'))).rejects.toThrow('db down');

    expect(inputs).toHaveLength(1);
    const failed = await withAdmin((client) =>
      client.query<{ id: string }>(
        "SELECT id FROM agent_runs WHERE workspace_id = $1 AND status = 'failed'",
        [workspaceId],
      ),
    );
    expect(failed.rows).toHaveLength(1);
    const { steps } = await loggedRun(failed.rows[0]?.id ?? '');
    expect(steps).toMatchObject([
      { kind: 'model' },
      { tool: 'broken', error_code: 'unexpected_error' },
      { tool: 'look_up', error_code: null },
    ]);
    expect(runs.rows[0]?.n).toBe(0);
  });

  it('hands each finished run to telemetry, every step timed with what it called and read', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const chat = scriptedChat([{ name: 'look_up', input: { query: 'launch' } }], answering(MOVED));
    const { telemetry, runs } = watched();
    const agent = agentOn(h, chat.model, {
      tools: [lookUp],
      telemetry,
    });

    const reply = await agent.run(ask('When do we launch?'));

    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      runId: reply.runId,
      workspaceId,
      personId: people.sara,
      surface: 'chat',
      origin: 'api',
      status: 'completed',
      finish: 'answer',
      plan: null,
      metrics: {
        planned: false,
        planAdherence: null,
        finishedAsPlanned: null,
        lookups: 1,
        emptyLookups: 0,
        citationsDropped: 0,
      },
      question: 'When do we launch?',
      answer: 'January 20.',
      citations: 1,
      inputTokens: 200,
      costUsd: 0.002,
    });
    const steps = runs[0]?.steps.flatMap((step): object[] => {
      if (step.kind === 'model') return [{ model: step.calls.map((call) => call.name) }];
      if (step.kind === 'tool')
        return [{ tool: step.tool, input: step.input, read: step.output?.includes(MOVED) }];
      return [];
    });
    expect(steps).toEqual([
      { model: ['look_up'] },
      { tool: 'look_up', input: { query: 'launch' }, read: true },
      { model: ['answer'] },
    ]);
    expect(runs[0]?.steps.every((step) => step.startedAt instanceof Date)).toBe(true);
  });

  it('looks before it answers: an answer, even an abstention, before any lookup is refused', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const abstain = { name: 'answer', input: { citations: [], answer: '', abstained: true } };
    const { agent, inputs } = agentWith(
      h,
      [],
      // Refused, so not a look.
      [{ name: 'no_such_tool', input: {} }],
      [abstain],
      [{ name: 'look_up', input: { query: 'launch' } }],
      answering(MOVED),
    );

    const reply = await agent.run(ask('When do we launch?'));

    expect(reply).toMatchObject({ answer: 'January 20.', abstained: false });
    expect(lastToolResults(inputs[2])).toEqual([
      expect.objectContaining({ name: 'answer', isError: true }),
    ]);
    expect(lastToolResults(inputs[2])[0]?.output).toContain('Look it up first');
  });

  it("the same lookup twice is served from the run's cache", async () => {
    const h = await readHarness();
    let reads = 0;
    const news = defineReadTool({
      name: 'news',
      description: 'The latest.',
      input: z.object({ about: z.string() }),
      surfaces: ['chat'],
      run: async () => {
        reads += 1;
        return { receipts: [{ type: 'live', id: 'news-1', text: 'Launch is January 20.' }] };
      },
    });
    const lookup = [{ name: 'news', input: { about: 'launch' } }];
    const chat = scriptedChat(lookup, lookup, [
      {
        name: 'answer',
        input: {
          citations: [{ ref: 'm1', quote: 'January 20' }],
          answer: 'Jan 20.',
          abstained: false,
        },
      },
    ]);
    const { telemetry, runs } = watched();
    const agent = agentOn(h, chat.model, {
      tools: [news],
      telemetry,
    });

    await agent.run(ask('When do we launch?'));

    expect(reads).toBe(1);
    const toolSteps = runs[0]?.steps.filter((step) => step.kind === 'tool') ?? [];
    expect(toolSteps.map((step) => step.kind === 'tool' && step.cached)).toEqual([false, true]);
    expect(lastToolResults(chat.inputs[2])[0]?.output).toContain('m1');
  });

  it('an action in between makes the same read run again', async () => {
    const h = await readHarness();
    let reads = 0;
    const issues = defineReadTool({
      name: 'issues',
      description: 'Open issues.',
      input: z.object({}),
      surfaces: ['chat'],
      run: async () => {
        reads += 1;
        return { receipts: [{ type: 'live', id: `issue-${reads}`, text: `Issue ${reads}.` }] };
      },
    });
    const close = defineActionTool({
      name: 'close_issue',
      description: 'Closes one.',
      input: z.object({}),
      change: z.object({}),
      surfaces: ['chat'],
      approval: 'none',
      prepare: async (_ctx, change) => ({ description: 'Close the issue.', change }),
      run: async () => ({ receipts: [], data: { closed: true } }),
    });
    const plan = {
      goal: 'Close the issue',
      finish: 'reply',
      steps: [{ tool: 'close_issue', why: 'asked' }],
    };
    const chat = scriptedChat(
      [
        { name: 'plan', input: plan },
        { name: 'issues', input: {} },
      ],
      [{ name: 'close_issue', input: {} }],
      [{ name: 'issues', input: {} }],
      [{ name: 'reply', input: { text: 'Closed.' } }],
    );
    const agent = agentOn(h, chat.model, {
      tools: [issues, close],
    });

    await agent.run(ask('Close the issue'));

    expect(reads).toBe(2);
  });

  it('plans before it changes anything: an action before a plan is refused, then runs', async () => {
    const h = await readHarness();
    const booked: unknown[] = [];
    const book = defineActionTool({
      name: 'make_booking',
      description: 'Books a meeting.',
      input: z.object({ with: z.string() }),
      change: z.object({ with: z.string() }),
      surfaces: ['chat'],
      approval: 'none',
      prepare: async (_ctx, change) => ({ description: 'Book the meeting.', change }),
      run: async (_ctx, input) => {
        booked.push(input);
        return { receipts: [], data: { booked: true } };
      },
    });
    const plan = {
      goal: 'Book a meeting with Ana',
      finish: 'reply',
      steps: [{ tool: 'make_booking', why: 'the meeting itself' }],
    };
    const chat = scriptedChat(
      [{ name: 'make_booking', input: { with: 'Ana' } }],
      [{ name: 'plan', input: plan }],
      [{ name: 'make_booking', input: { with: 'Ana' } }],
      [{ name: 'reply', input: { text: 'Booked.' } }],
    );
    const { telemetry, runs } = watched();
    const agent = agentOn(h, chat.model, {
      tools: [book],
      telemetry,
    });

    const reply = await agent.run(ask('Book me a meeting with Ana'));

    expect(reply.answer).toBe('Booked.');
    expect(lastToolResults(chat.inputs[1])[0]?.output).toContain('Plan first');
    expect(booked).toEqual([{ with: 'Ana' }]);
    expect(runs[0]?.metrics).toMatchObject({ planned: true, planAdherence: 1, refusedCalls: 1 });
  });

  it('a read still running at the reserve comes back out_of_time', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const h = await readHarness();
      const { agent, inputs } = agentWith(
        h,
        [stuck],
        [{ name: 'stuck', input: {} }],
        [{ name: 'answer', input: { answer: '', abstained: true, citations: [] } }],
      );
      const called = new Promise<void>((resolve) => {
        stuckCalled = resolve;
      });
      const running = agent.run(ask('Is the board meeting on?'));
      await called;
      await vi.advanceTimersByTimeAsync(15_000);
      const reply = await running;

      expect(reply.abstained).toBe(true);
      const shown = inputs[1]?.messages.at(-1);
      expect(shown).toMatchObject({
        role: 'tool',
        results: [{ name: 'stuck', isError: true, output: expect.stringContaining('out_of_time') }],
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
