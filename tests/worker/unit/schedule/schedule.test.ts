import type { ScheduleDeps } from '@worker/common/types/schedule.ts';
import { runSchedule } from '@worker/schedule/schedule.ts';
import { expect, it, vi } from 'vitest';

const clock = { now: () => new Date('2026-12-17T08:00:00Z') };
const databaseBusy = async () => {
  throw new Error('database busy');
};

it('a task that fails doesn’t stop the ones after it', async () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  const invitesToBook = vi.fn(async () => []);
  const prune = vi.fn(async () => 0);
  // Only what an idle pass touches.
  const deps = {
    inbox: { queue: { readyThreads: databaseBusy }, clock, limits: { quietMs: 1, maxBatch: 1 } },
    briefings: { directory: { briefingCandidates: databaseBusy }, clock },
    booking: { invites: { invitesToBook }, clock },
    jobs: { prune },
    clock,
  } as unknown as ScheduleDeps;

  await runSchedule(deps);
  expect(invitesToBook).toHaveBeenCalledOnce();
  expect(prune).toHaveBeenCalledOnce();
  expect(logged).toHaveBeenCalledTimes(2);
});
