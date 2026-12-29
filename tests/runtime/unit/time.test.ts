import { LIMITS } from '@agent/constants/limits.ts';
import { backoffMs, createDeadline, pause } from '@eara/runtime';
import { fixedClock } from '@support/mocks/runtime.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const START = new Date('2026-12-20T09:00:00Z');

describe('the deadline', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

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

describe('backoff', () => {
  it('doubles each retry, with jitter of half either way', () => {
    expect(backoffMs(0, 250, () => 0.5)).toBe(250);
    expect(backoffMs(2, 250, () => 0)).toBe(500);
    expect(backoffMs(1, 250, () => 1)).toBe(750);
  });

  it('a pause ends early when the run is cut off', async () => {
    const controller = new AbortController();
    const paused = pause(60_000, controller.signal);
    controller.abort();
    await expect(paused).resolves.toBeUndefined();
  });
});
