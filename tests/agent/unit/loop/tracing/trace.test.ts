import { createTrace, recordTransition, stepLogs } from '@agent/loop/tracing/trace.ts';
import { describe, expect, it } from 'vitest';

const AT = new Date('2026-12-20T09:00:00Z');

describe('the trace', () => {
  it('logs a transition as a state step with where it went and why', () => {
    const trace = createTrace();
    recordTransition(trace, { from: 'step', to: 'act', reason: 'tool calls', at: AT });
    expect(stepLogs(trace.steps)).toEqual([
      {
        index: 0,
        kind: 'state',
        tool: null,
        input: { from: 'step', to: 'act', reason: 'tool calls' },
        receiptIds: [],
        errorCode: null,
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: 0,
      },
    ]);
  });
});
