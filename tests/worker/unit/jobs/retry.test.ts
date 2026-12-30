import { retryWait } from '@worker/jobs/retry.ts';
import { expect, it } from 'vitest';

it('waits longer after each try, then gives up; at once when no retry can help', () => {
  const waits = [1, 2, 3, 4, 5].map((tries) => retryWait('channel_unavailable', tries));
  expect(waits).toEqual([30_000, 120_000, 600_000, 3_600_000, null]);
  expect(retryWait('invalid_input', 1)).toBeNull();
  // However long its service is away.
  expect(retryWait('no_handler', 100)).toBe(1_800_000);
  expect(retryWait('not_yet', 100)).toBe(60_000);
});
