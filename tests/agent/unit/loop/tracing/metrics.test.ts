import { assessRun } from '@agent/loop/tracing/metrics.ts';
import type { TracedModelStep, TracedStep, TracedToolStep } from '@eara/core';
import { describe, expect, it } from 'vitest';

const at = new Date('2026-12-18T09:00:00Z');

const model = (...calls: { name: string; input: unknown }[]): TracedModelStep => ({
  kind: 'model',
  startedAt: at,
  latencyMs: 900,
  inputTokens: 100,
  cachedInputTokens: 0,
  outputTokens: 20,
  costUsd: 0.001,
  calls,
  contextTokens: 800,
  shortened: 0,
});

const tool = (
  name: string,
  input: unknown,
  result: {
    found?: number;
    errorCode?: string;
    latencyMs?: number;
    cached?: boolean;
    retries?: number;
  } = {},
): TracedToolStep => ({
  kind: 'tool',
  startedAt: at,
  latencyMs: result.latencyMs ?? 100,
  tool: name,
  input,
  output: '{}',
  found: result.found ?? 0,
  receiptIds: [],
  errorCode: result.errorCode ?? null,
  cached: result.cached ?? false,
  retries: result.retries ?? 0,
});

const NO_ACTIONS: ReadonlySet<string> = new Set();
const NO_CHECKS = { removed: [], hidden: 0, flagged: 0, unchecked: 0 };

const move = (reason: string): TracedStep => ({
  kind: 'state',
  startedAt: at,
  latencyMs: 0,
  from: 'evaluate',
  to: 'step',
  reason,
});

const PLAN = {
  goal: 'Find what Omar owes',
  finish: 'answer',
  steps: [
    { tool: 'search_memory', why: 'what was said' },
    { tool: 'list_commitments', why: 'his open promises' },
  ],
};

describe('assessing a run from its steps', () => {
  it('measures the plan against what ran, and how the lookups went', () => {
    const search = { query: 'Omar owes' };
    const steps: TracedStep[] = [
      model({ name: 'plan', input: PLAN }, { name: 'search_memory', input: search }),
      tool('plan', PLAN),
      tool('search_memory', search, { found: 2, latencyMs: 300 }),
      model({ name: 'search_memory', input: search }, { name: 'get_source', input: { ref: 'm9' } }),
      tool('search_memory', search, { found: 0, latencyMs: 200 }),
      tool('get_source', { ref: 'm9' }, { errorCode: 'not_found', latencyMs: 50 }),
      model({ name: 'answer', input: {} }),
    ];

    const { plan, metrics } = assessRun(steps, 'abstain', 1, NO_ACTIONS, NO_CHECKS);

    expect(plan).toEqual(PLAN);
    expect(metrics).toEqual({
      planned: true,
      replans: 0,
      planAdherence: 0.5,
      unplannedLookups: 1,
      finishedAsPlanned: true,
      modelSteps: 3,
      lookups: 3,
      emptyLookups: 1,
      repeatedLookups: 1,
      refusedCalls: 0,
      toolErrors: 1,
      lookupMs: 550,
      citationsDropped: 1,
      parts: 0,
      partsBlocked: 0,
      repairs: 0,
      stalls: 0,
      cachedLookups: 0,
      retries: 0,
      escalated: false,
      clarified: false,
      approvalAsked: false,
      actionsApplied: 0,
      peakContextTokens: 800,
      shortenedResults: 0,
      secretsRemoved: 0,
      inputsFlagged: 0,
      inputsUnchecked: 0,
      stoppedBy: null,
      outputChanged: false,
    });
  });

  it("the context's peak and what was shortened", () => {
    const steps: TracedStep[] = [
      { ...model({ name: 'look_up', input: {} }), contextTokens: 1_200, shortened: 2 },
      { ...model({ name: 'answer', input: {} }), contextTokens: 900, shortened: 3 },
    ];
    expect(assessRun(steps, 'answer', 0, NO_ACTIONS, NO_CHECKS).metrics).toMatchObject({
      peakContextTokens: 1_200,
      shortenedResults: 5,
    });
  });

  it('what the checks found: secrets taken out, instructions flagged, a reply changed', () => {
    const steps: TracedStep[] = [
      model({ name: 'answer', input: {} }),
      {
        kind: 'state',
        startedAt: at,
        latencyMs: 0,
        from: 'finish',
        to: 'finish',
        reason: 'output check: secret',
      },
    ];
    const checks = { removed: ['password' as const], hidden: 3, flagged: 1, unchecked: 2 };
    expect(assessRun(steps, 'answer', 0, NO_ACTIONS, checks).metrics).toMatchObject({
      secretsRemoved: 3,
      inputsFlagged: 1,
      inputsUnchecked: 2,
      outputChanged: true,
    });
  });

  it.each([
    ['the limit that left it only finishing', ['admitted', 'finish only: cost'], 'cost'],
    ['the first of two', ['finish only: tool_calls', 'out of budget: time'], 'tool_calls'],
    ['getting nowhere', ['stalled', 'finish only: stalled'], 'stalled'],
    ['nothing, when it ended by itself', ['admitted', 'finishing call'], null],
  ])('says what cut a run short: %s', (_, reasons, stoppedBy) => {
    const { metrics } = assessRun(reasons.map(move), 'answer', 0, NO_ACTIONS, NO_CHECKS);
    expect(metrics.stoppedBy).toBe(stoppedBy);
  });

  it('notes when the run asked what they meant', () => {
    const steps: TracedStep[] = [model({ name: 'clarify', input: { question: 'Which launch?' } })];
    expect(assessRun(steps, 'clarify', 0, NO_ACTIONS, NO_CHECKS).metrics.clarified).toBe(true);
  });

  it('notes a change put to the asker, and counts the changes made', () => {
    const actions = new Set(['book_meeting']);
    const proposed: TracedStep[] = [
      { ...tool('book_meeting', { title: 'Review' }), output: 'proposed' },
      {
        kind: 'state',
        startedAt: at,
        latencyMs: 0,
        from: 'act',
        to: 'finish',
        reason: 'approval needed',
      },
    ];
    expect(assessRun(proposed, 'approve', 0, actions, NO_CHECKS).metrics).toMatchObject({
      approvalAsked: true,
      actionsApplied: 0,
    });
    const applied: TracedStep[] = [
      tool('book_meeting', { title: 'Review' }, { found: 1 }),
      tool('book_meeting', { title: 'Again' }, { errorCode: 'forbidden' }),
      tool('search_memory', { query: 'launch' }, { found: 1 }),
    ];
    expect(assessRun(applied, 'answer', 0, actions, NO_CHECKS).metrics).toMatchObject({
      approvalAsked: false,
      actionsApplied: 1,
    });
  });

  it('counts retries, and whether the run stopped to tell the asker', () => {
    const steps: TracedStep[] = [
      model({ name: 'search_memory', input: { query: 'launch' } }),
      tool('search_memory', { query: 'launch' }, { found: 1, retries: 2 }),
      {
        kind: 'state',
        startedAt: at,
        latencyMs: 0,
        from: 'step',
        to: 'finish',
        reason: 'escalate: model unavailable',
      },
    ];
    expect(assessRun(steps, 'escalate', 0, NO_ACTIONS, NO_CHECKS).metrics).toMatchObject({
      retries: 2,
      escalated: true,
    });
  });

  it('counts the parts asked for and blocked, repairs, stalls and lookups served from the cache', () => {
    const state = (reason: string): TracedStep => ({
      kind: 'state',
      startedAt: at,
      latencyMs: 0,
      from: 'evaluate',
      to: 'step',
      reason,
    });
    const parts = [
      { id: 'date', text: 'the launch date' },
      { id: 'owner', text: 'who owns it' },
    ];
    const answer = (status: 'done' | 'blocked') => ({
      name: 'answer',
      input: {
        citations: [],
        answer: 'x',
        abstained: false,
        parts: [
          { id: 'date', status: 'done' },
          { id: 'owner', status },
        ],
      },
    });
    const search = { query: 'launch' };
    const steps: TracedStep[] = [
      model({ name: 'plan', input: { ...PLAN, parts } }, { name: 'search_memory', input: search }),
      tool('search_memory', search, { found: 0 }),
      model({ name: 'search_memory', input: search }),
      tool('search_memory', search, { found: 0, cached: true }),
      state('stalled'),
      model(answer('done')),
      state('repair'),
      model(answer('blocked')),
    ];

    expect(assessRun(steps, 'answer', 0, NO_ACTIONS, NO_CHECKS).metrics).toMatchObject({
      parts: 2,
      partsBlocked: 1,
      repairs: 1,
      stalls: 1,
      cachedLookups: 1,
    });
  });

  it('without a valid plan there is nothing to adhere to; a later plan is a replan', () => {
    const steps: TracedStep[] = [
      model({ name: 'plan', input: { goal: 'no steps or finish' } }, { name: 'reply', input: {} }),
      tool('plan', {}, { errorCode: 'invalid_input' }),
    ];
    expect(assessRun(steps, 'reply', 0, NO_ACTIONS, NO_CHECKS)).toMatchObject({
      plan: null,
      metrics: { planned: false, planAdherence: null, finishedAsPlanned: null, refusedCalls: 1 },
    });

    const replanned: TracedStep[] = [
      model({ name: 'plan', input: { ...PLAN, finish: 'reply', steps: [] } }),
      model({ name: 'plan', input: PLAN }, { name: 'answer', input: {} }),
    ];
    expect(assessRun(replanned, 'answer', 0, NO_ACTIONS, NO_CHECKS).metrics).toMatchObject({
      planned: true,
      replans: 1,
      planAdherence: null,
      finishedAsPlanned: false,
    });
  });

  it('counts a call the loop refused as refused, never as a lookup, as the loop itself does', () => {
    const search = { query: 'Omar owes' };
    const steps: TracedStep[] = [
      model({ name: 'search_memory', input: search }),
      tool('search_memory', search, { errorCode: 'needs_plan', latencyMs: 0 }),
      model({ name: 'reply', input: {} }),
    ];

    expect(assessRun(steps, 'reply', 0, NO_ACTIONS, NO_CHECKS).metrics).toMatchObject({
      lookups: 0,
      emptyLookups: 0,
      refusedCalls: 1,
      toolErrors: 0,
    });
  });
});
