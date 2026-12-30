import { createUnfinished } from '@voice-app/common/unfinished.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const after = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Whether it was still waiting, and what it said in the end. */
async function waitingFor(work: Promise<unknown>[], maxMs: number, checkAfterMs: number) {
  const unfinished = createUnfinished();
  for (const each of work) unfinished.add(each).catch(() => {});
  let ended: number | null = null;
  unfinished.end(maxMs).then((left) => {
    ended = left;
  });
  await vi.advanceTimersByTimeAsync(checkAfterMs);
  return ended;
}

it('waits for the work people were told is under way, also when some of it fails', async () => {
  const failing = after(100).then(() => Promise.reject(new Error('down')));
  expect(await waitingFor([after(2_000), failing], 7_000, 1_900)).toBeNull();
  expect(await waitingFor([after(2_000), after(100)], 7_000, 2_100)).toBe(0);
});

it('stops waiting in the end, and says how much was left', async () => {
  expect(await waitingFor([after(20_000), after(100)], 7_000, 6_900)).toBeNull();
  expect(await waitingFor([after(20_000), after(100)], 7_000, 7_100)).toBe(1);
});

it('gives back what the work gives', async () => {
  await expect(createUnfinished().add(Promise.resolve('done'))).resolves.toBe('done');
});
