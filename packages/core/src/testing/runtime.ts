import type { Clock, Ids } from '../ports/runtime.ts';

export interface FixedClock extends Clock {
  set(date: Date): void;
  advanceMs(ms: number): void;
}

/** A clock that only moves when a test moves it. */
export function fixedClock(start: Date): FixedClock {
  let current = new Date(start);
  return {
    now: () => new Date(current),
    set: (date) => {
      current = new Date(date);
    },
    advanceMs: (ms) => {
      current = new Date(current.getTime() + ms);
    },
  };
}

/**
 * Deterministic ids that are still valid RFC 9562 v4 UUIDs (Zod's `z.uuid()` checks
 * the version and variant nibbles): 00000000-0000-4000-8000-000000000001, ...
 */
export function sequentialIds(start = 1): Ids {
  let next = start;
  return {
    uuid: () => {
      const id = `00000000-0000-4000-8000-${next.toString(16).padStart(12, '0')}`;
      next += 1;
      return id;
    },
  };
}
