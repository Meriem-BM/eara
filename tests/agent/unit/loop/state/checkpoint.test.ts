import { createEvidence } from '@agent/loop/answer/evidence.ts';
import { CHECKPOINT_VERSION } from '@agent/loop/schemas/saved-state.ts';
import { fromCheckpoint, toCheckpoint } from '@agent/loop/state/checkpoint.ts';
import { createTrace, recordTransition } from '@agent/loop/tracing/trace.ts';
import type { RunState } from '@agent/loop/types/state.ts';
import { NOTHING_SPENT } from '@eara/runtime';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

const NOW = new Date('2026-12-20T09:00:00Z');
const RUN_ID = testUuid(1);
const memory = {
  type: 'record',
  id: testUuid(2),
  text: 'We moved the launch.',
} as const;
const meeting = { type: 'calendar', id: 'evt-1', text: 'Board review at 3pm' } as const;

function stateWithCalendar(): RunState {
  const evidence = createEvidence();
  evidence.add([memory]);
  evidence.add([meeting]);
  const trace = createTrace();
  recordTransition(trace, { from: 'intake', to: 'step', reason: 'admitted', at: NOW });
  return {
    runId: RUN_ID,
    startedAt: NOW,
    machine: { phase: 'evaluate' },
    messages: [
      { role: 'user', content: 'When is the launch, and am I free?' },
      {
        role: 'assistant',
        toolCalls: [
          { id: 'c1', name: 'search_memory', input: { query: 'launch' } },
          { id: 'c2', name: 'my_meetings', input: { day: 'today' } },
        ],
      },
      {
        role: 'tool',
        results: [
          {
            callId: 'c1',
            name: 'search_memory',
            output: '{"items":[{"ref":"m1"}]}',
            isError: false,
          },
          {
            callId: 'c2',
            name: 'my_meetings',
            output: '{"items":[{"text":"Board review at 3pm"}]}',
            isError: false,
          },
        ],
      },
    ],
    evidence,
    trace,
    spent: { ...NOTHING_SPENT, steps: 1, toolCalls: 2, inputTokens: 100, costUsd: 0.001 },
    unkeptCalls: new Set(['c2']),
    goal: { text: 'Launch and my day', parts: [{ id: 'launch', text: 'the launch date' }] },
    progress: { stepsWithoutProgress: 1, stalls: 0, tried: [], noted: false },
    repairs: 1,
    clarifications: 0,
    pending: null,
    fallback: {
      kind: 'answer',
      input: { answer: 'Feb 3.', abstained: false, citations: [] },
      callId: 'c3',
    },
    checks: { removed: ['password'], hidden: 1, flagged: 1, unchecked: 1 },
    calendarReads: [],
  };
}

describe('the checkpoint', () => {
  it('round-trips the machine, messages, refs, trace and spent budget', () => {
    const state = stateWithCalendar();
    const checkpoint = toCheckpoint(state, NOW, false);
    expect(checkpoint).toMatchObject({
      version: CHECKPOINT_VERSION,
      expiresAt: new Date(NOW.getTime() + 24 * 60 * 60_000),
    });
    const restored = fromCheckpoint(RUN_ID, JSON.parse(JSON.stringify(checkpoint.state)));
    expect(restored).toMatchObject({
      runId: RUN_ID,
      startedAt: NOW,
      machine: { phase: 'evaluate' },
      spent: state.spent,
      trace: { steps: state.trace.steps },
      goal: state.goal,
      progress: state.progress,
      repairs: 1,
      clarifications: 0,
      pending: null,
      fallback: state.fallback,
      checks: state.checks,
    });
    expect(restored?.messages.slice(0, 2)).toEqual(state.messages.slice(0, 2));
    expect(restored?.evidence.get('m1')).toEqual(memory);
  });

  it('keeps a calendar ref reserved but not its content', () => {
    const checkpoint = toCheckpoint(stateWithCalendar(), NOW, false);
    expect(JSON.stringify(checkpoint.state)).not.toContain('Board review');

    const restored = fromCheckpoint(RUN_ID, JSON.parse(JSON.stringify(checkpoint.state)));
    expect(restored?.evidence.get('m2')).toBeUndefined();
    const other = { ...memory, id: testUuid(3), text: 'Budget is set.' };
    expect(restored?.evidence.add([other])[0]?.ref).toBe('m3');
  });

  it("a calendar result's brief is not kept, and a memory one's is", () => {
    const state = stateWithCalendar();
    state.messages = state.messages.map((message) =>
      message.role === 'tool'
        ? {
            role: 'tool',
            results: message.results.map((result) => ({
              ...result,
              brief: `{"items":[{"text":"${result.callId === 'c2' ? 'Board review' : 'launch'}"}]}`,
            })),
          }
        : message,
    );
    const saved = JSON.parse(JSON.stringify(toCheckpoint(state, NOW, false).state));
    expect(JSON.stringify(saved)).not.toContain('Board review');
    const restored = fromCheckpoint(RUN_ID, saved);
    const tool = restored?.messages[2];
    expect(tool?.role === 'tool' ? tool.results[0]?.brief : null).toContain('launch');
  });

  it('a checkpoint without briefs restores', () => {
    const saved = JSON.parse(JSON.stringify(toCheckpoint(stateWithCalendar(), NOW, false).state));
    const restored = fromCheckpoint(RUN_ID, saved);
    const tool = restored?.messages[2];
    expect(tool?.role === 'tool' ? tool.results[0] : null).toEqual({
      callId: 'c1',
      name: 'search_memory',
      output: '{"items":[{"ref":"m1"}]}',
      isError: false,
    });
  });

  it('fromCheckpoint returns null for another version or a bad shape', () => {
    const { state } = toCheckpoint(stateWithCalendar(), NOW, false);
    const saved = JSON.parse(JSON.stringify(state));
    expect(fromCheckpoint(RUN_ID, { ...saved, version: CHECKPOINT_VERSION + 1 })).toBeNull();
    expect(fromCheckpoint(RUN_ID, { ...saved, messages: 'nope' })).toBeNull();
    expect(fromCheckpoint(RUN_ID, null)).toBeNull();
    // The first version saved no goal and no progress.
    const { goal: _, progress: __, repairs: ___, ...older } = saved;
    expect(fromCheckpoint(RUN_ID, { ...older, version: 1 })).toBeNull();
  });
});
