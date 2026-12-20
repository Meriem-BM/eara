import { backoffMs, pause } from '@agent/loop/recover/backoff.ts';
import { describe, expect, it } from 'vitest';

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
