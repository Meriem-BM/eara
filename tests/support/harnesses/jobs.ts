import type { Database } from '@eara/storage';
import { retryWait } from '@worker/jobs/retry.ts';
import { giveUpJob, tryJob } from '@worker/jobs/run.ts';
import type { FixedClock } from '../mocks/runtime.ts';

export type Settle = (options?: { untilGivenUp?: boolean }) => Promise<void>;

/**
 * The worker's own tries, without the engine that spaces them out: its real waits are too
 * long for a test, so the clock moves instead.
 */
export function jobRunner(
  admin: Database,
  worker: Parameters<typeof tryJob>[0],
  clock: FixedClock,
): Settle {
  const waiting = new Map<string, { tries: number; due: Date }>();
  const nextDue = async () => {
    const pending = await admin
      .selectFrom('jobs')
      .select('id')
      .where('status', '=', 'pending')
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return pending.find(({ id }) => (waiting.get(id)?.due ?? clock.now()) <= clock.now())?.id;
  };
  const runJob = async (id: string) => {
    const tries = (waiting.get(id)?.tries ?? 0) + 1;
    const error = await tryJob(worker, id);
    if (error === null) return;
    const wait = retryWait(error, tries);
    if (wait === null) await giveUpJob(worker, id, error);
    else waiting.set(id, { tries, due: new Date(clock.now().getTime() + wait) });
  };
  return async (options) => {
    let idle = 0;
    for (let pass = 0; pass < 200; pass += 1) {
      const id = await nextDue();
      if (id !== undefined) {
        idle = 0;
        await runJob(id);
        continue;
      }
      // Past the longest wait between tries, a few times over.
      if (options?.untilGivenUp !== true || idle >= 3) return;
      idle += 1;
      clock.advanceMs(60 * 60_000);
    }
  };
}
