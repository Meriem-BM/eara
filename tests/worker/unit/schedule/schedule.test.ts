import type { ScheduleDeps } from '@worker/common/types/schedule.ts';
import { repeat } from '@worker/schedule/repeat.ts';
import { scheduledLoops } from '@worker/schedule/schedule.ts';
import { expect, it, vi } from 'vitest';

const clock = { now: () => new Date('2026-12-17T08:00:00Z') };

it('runs each task in its own loop: an inbox that hangs holds up nothing else', async () => {
  const invitesToBook = vi.fn(async () => []);
  const prune = vi.fn(async () => 0);
  const expireBefore = vi.fn(async () => 0);
  // Only what an idle pass touches.
  const deps = {
    inbox: {
      queue: { readyThreads: () => new Promise(() => {}) },
      clock,
      limits: { quietMs: 1, maxBatch: 1 },
    },
    briefings: null,
    booking: { invites: { invitesToBook }, clock },
    jobs: { prune },
    savedRuns: { expireBefore },
    operations: null,
    clock,
  } as unknown as ScheduleDeps;

  const loops = scheduledLoops(deps, 60_000);
  expect(loops.map((loop) => loop.name)).toEqual([
    'inbox',
    'meeting bots',
    'old jobs',
    'saved runs',
  ]);
  const [inbox, ...others] = loops;
  if (inbox === undefined) throw new Error('no inbox loop');
  // Its pass never ends, so it is never stopped.
  repeat(inbox);
  const running = others.map(repeat);
  await vi.waitFor(() => {
    expect(invitesToBook).toHaveBeenCalledOnce();
    expect(prune).toHaveBeenCalledOnce();
    expect(expireBefore).toHaveBeenCalledOnce();
  });
  await Promise.all(running.map((loop) => loop.stop()));
});
