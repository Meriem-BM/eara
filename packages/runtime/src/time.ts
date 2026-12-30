import type { Limits } from './types/budget.ts';
import type { Clock } from './types/model.ts';

// Stops a run on time, and waits between retries.

/** Stops whatever is still running when the time is up. */
export interface Deadline {
  at: Date;
  /** The last step may use all the time. Any other step stops earlier, to leave some for it. */
  signalFor(finishOnly: boolean): AbortSignal;
  /** Stops the timers when the request is done. */
  dispose(): void;
}

export function createDeadline(
  clock: Clock,
  { timeMs, reserveMs }: Pick<Limits, 'timeMs' | 'reserveMs'>,
  /** Stops it sooner. */
  cancelled?: AbortSignal,
): Deadline {
  const at = new Date(clock.now().getTime() + timeMs);
  const timers: ReturnType<typeof setTimeout>[] = [];

  // We don't use AbortSignal.timeout, because dispose can't stop it and tests can't move it.
  const abortAfter = (ms: number): AbortSignal => {
    const controller = new AbortController();
    const abort = () => controller.abort(new DOMException('Out of time', 'TimeoutError'));
    timers.push(setTimeout(abort, Math.max(0, ms)));
    return cancelled === undefined
      ? controller.signal
      : AbortSignal.any([controller.signal, cancelled]);
  };

  // Both start now, so a later step can't get more time.
  const reserve = abortAfter(timeMs - reserveMs);
  const end = abortAfter(timeMs);

  return {
    at,
    signalFor: (finishOnly) => (finishOnly ? end : reserve),
    dispose: () => {
      for (const timer of timers) clearTimeout(timer);
      timers.length = 0;
    },
  };
}

/**
 * How long to wait before a retry, counted from 0. It doubles each time, and is made up to
 * half shorter or longer at random, so many retries don't come at once.
 */
export const backoffMs = (retry: number, baseMs: number, random: () => number): number =>
  baseMs * 2 ** retry * (0.5 + random());

/** Waits, or stops waiting when the run is out of time. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}
