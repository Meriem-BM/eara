import { assessRun } from '@agent/loop/record/metrics.ts';
import type { TracedModelStep, TracedStep, TracedToolStep } from '@eara/core';
import { describe, expect, it } from 'vitest';

const at = new Date('2026-12-18T09:00:00Z');

const model = (...calls: { name: string; input: unknown }[]): TracedModelStep => ({
  kind: 'model',
  startedAt: at,
  latencyMs: 900,
  inputTokens: 100,
  outputTokens: 20,
  costUsd: 0.001,
  calls,
});

const tool = (
  name: string,
  input: unknown,
  result: { found?: number; errorCode?: string; latencyMs?: number } = {},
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

    const { plan, metrics } = assessRun(steps, 'abstain', 1);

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
    });
  });

  it('without a valid plan there is nothing to adhere to; a later plan is a replan', () => {
    const steps: TracedStep[] = [
      model({ name: 'plan', input: { goal: 'no steps or finish' } }, { name: 'reply', input: {} }),
      tool('plan', {}, { errorCode: 'invalid_input' }),
    ];
    expect(assessRun(steps, 'reply', 0)).toMatchObject({
      plan: null,
      metrics: { planned: false, planAdherence: null, finishedAsPlanned: null, refusedCalls: 1 },
    });

    const replanned: TracedStep[] = [
      model({ name: 'plan', input: { ...PLAN, finish: 'reply', steps: [] } }),
      model({ name: 'plan', input: PLAN }, { name: 'answer', input: {} }),
    ];
    expect(assessRun(replanned, 'answer', 0).metrics).toMatchObject({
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

    expect(assessRun(steps, 'reply', 0).metrics).toMatchObject({
      lookups: 0,
      emptyLookups: 0,
      refusedCalls: 1,
      toolErrors: 0,
    });
  });
});
