import { LIMITS } from '@agent/limits.ts';
import { createDeadline } from '@agent/loop/state/deadline.ts';
import { fixedClock } from '@support/mocks/runtime.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const START = new Date('2026-12-20T09:00:00Z');

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => vi.useRealTimers());

describe('the deadline', () => {
  it('a step signal aborts at the reserve, a finishing one at the deadline', () => {
    const deadline = createDeadline(fixedClock(START), LIMITS.chat);
    const step = deadline.signalFor(false);
    const finishing = deadline.signalFor(true);
    expect(deadline.at).toEqual(new Date(START.getTime() + 20_000));

    vi.advanceTimersByTime(14_999);
    expect(step.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(step.aborted).toBe(true);
    expect(finishing.aborted).toBe(false);
    vi.advanceTimersByTime(5_000);
    expect(finishing.aborted).toBe(true);
    deadline.dispose();
  });

  it('dispose leaves no timer running', () => {
    const deadline = createDeadline(fixedClock(START), LIMITS.chat);
    deadline.signalFor(false);
    deadline.signalFor(true);
    deadline.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
