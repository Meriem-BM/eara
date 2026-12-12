import type { Clock, Ids } from '@eara/core';

// A clock and ids tests control, so every run produces the same rows.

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
 * A fixed id that is still a valid RFC 9562 v4 UUID (Zod's `z.uuid()` checks the
 * version and variant nibbles): testUuid(0xa1) = 00000000-0000-4000-8000-0000000000a1.
 */
export const testUuid = (n: number): string =>
  `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

/** testUuid(start), testUuid(start + 1), ... */
export function sequentialIds(start = 1): Ids {
  let next = start;
  return {
    uuid: () => {
      const id = testUuid(next);
      next += 1;
      return id;
    },
  };
}
