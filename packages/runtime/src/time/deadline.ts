import type { Limits } from '../budget/limits.ts';
import type { Clock } from '../model/ports.ts';

/**
 * When this request must be done, as signals that cancel what is still running: a step
 * that may look further is cut off at the reserve, the finishing step at the deadline.
 */
export interface Deadline {
  at: Date;
  signalFor(finishOnly: boolean): AbortSignal;
  /** Clears every timer, so nothing outlives the request. */
  dispose(): void;
}

export function createDeadline(
  clock: Clock,
  limits: Pick<Limits, 'timeMs' | 'reserveMs'>,
): Deadline {
  const at = new Date(clock.now().getTime() + limits.timeMs);
  const timers: ReturnType<typeof setTimeout>[] = [];
  // Timers, not AbortSignal.timeout: they stop with dispose, and tests can move them.
  // Both start now, so a later step can't push its own end further out.
  const abortAfter = (ms: number): AbortSignal => {
    const controller = new AbortController();
    const abort = () => controller.abort(new DOMException('Out of time', 'TimeoutError'));
    timers.push(setTimeout(abort, Math.max(0, ms)));
    return controller.signal;
  };
  const reserve = abortAfter(limits.timeMs - limits.reserveMs);
  const end = abortAfter(limits.timeMs);
  return {
    at,
    signalFor: (finishOnly) => (finishOnly ? end : reserve),
    dispose: () => {
      for (const timer of timers) clearTimeout(timer);
      timers.length = 0;
    },
  };
}
