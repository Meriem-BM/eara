import { LIMITS } from '@agent/limits.ts';
import { checkBudget, NOTHING_SPENT } from '@agent/loop/state/budget.ts';
import { describe, expect, it } from 'vitest';

const START = new Date('2026-12-20T09:00:00Z');
const DEADLINE = new Date(START.getTime() + LIMITS.chat.timeMs);
const check = (spent: Partial<typeof NOTHING_SPENT>, now = START) =>
  checkBudget(LIMITS.chat, { ...NOTHING_SPENT, ...spent }, DEADLINE, now);

describe('the budget', () => {
  it('is open with nothing spent, and an unknown price spends no money', () => {
    expect(check({})).toEqual({ verdict: 'open' });
    expect(check({ costUsd: null })).toEqual({ verdict: 'open' });
  });

  it('leaves only finishing for the last step', () => {
    expect(check({ steps: 5 })).toEqual({ verdict: 'finish_only', reason: 'steps' });
    expect(check({ steps: 6 })).toEqual({ verdict: 'exhausted', reason: 'steps' });
  });

  it('keeps the reserve for finishing, and nothing past the deadline', () => {
    const reserve = new Date(DEADLINE.getTime() - LIMITS.chat.reserveMs);
    expect(check({}, reserve)).toEqual({ verdict: 'finish_only', reason: 'time' });
    expect(check({}, DEADLINE)).toEqual({ verdict: 'exhausted', reason: 'time' });
  });

  it('leaves only finishing once tool calls, tokens or money run out', () => {
    expect(check({ toolCalls: 16 })).toEqual({ verdict: 'finish_only', reason: 'tool_calls' });
    expect(check({ inputTokens: 90_000, outputTokens: 10_000 })).toEqual({
      verdict: 'finish_only',
      reason: 'tokens',
    });
    expect(check({ costUsd: 0.05 })).toEqual({ verdict: 'finish_only', reason: 'cost' });
  });
});
