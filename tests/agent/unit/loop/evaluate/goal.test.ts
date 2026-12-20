import { goalFrom } from '@agent/loop/evaluate/goal.ts';
import type { ToolCall, ToolResult } from '@eara/core';
import { describe, expect, it } from 'vitest';

const planCall = (id: string, input: object): ToolCall => ({ id, name: 'plan', input });
const ok = (callId: string): ToolResult => ({ callId, name: 'plan', output: '{}', isError: false });
const refused = (callId: string): ToolResult => ({
  callId,
  name: 'plan',
  output: '{"error":{}}',
  isError: true,
});
const twoParts = {
  goal: 'Launch and owner',
  finish: 'answer',
  steps: [],
  parts: [
    { id: 'date', text: 'the launch date' },
    { id: 'owner', text: 'who owns it' },
  ],
};

describe('the goal', () => {
  it('takes the goal and parts from a plan that ran', () => {
    expect(goalFrom([planCall('c1', twoParts)], [ok('c1')], null)).toEqual({
      text: 'Launch and owner',
      parts: [
        { id: 'date', text: 'the launch date' },
        { id: 'owner', text: 'who owns it' },
      ],
    });
  });

  it("the latest plan's parts are the goal", () => {
    const first = goalFrom([planCall('c1', twoParts)], [ok('c1')], null);
    const replan = { ...twoParts, goal: 'Owner only', parts: [{ id: 'owner', text: 'who' }] };
    expect(goalFrom([planCall('c2', replan)], [ok('c2')], first)).toEqual({
      text: 'Owner only',
      parts: [{ id: 'owner', text: 'who' }],
    });
  });

  it('keeps the goal when the plan call was refused or malformed', () => {
    const current = { text: 'Launch', parts: [] };
    expect(goalFrom([planCall('c1', twoParts)], [refused('c1')], current)).toBe(current);
    expect(goalFrom([planCall('c2', { goal: '' })], [ok('c2')], current)).toBe(current);
    expect(goalFrom([], [], null)).toBeNull();
  });

  it('a plan without parts is a goal with none', () => {
    const { parts: _, ...noParts } = twoParts;
    expect(goalFrom([planCall('c1', noParts)], [ok('c1')], null)).toEqual({
      text: 'Launch and owner',
      parts: [],
    });
  });
});
