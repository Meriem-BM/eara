import { HOUR_MS, MINUTE_MS } from '../common/utils/time.ts';

/** The wait after each failed try; after the last one, the job is given up. */
const WAITS_MS = [MINUTE_MS / 2, 2 * MINUTE_MS, 10 * MINUTE_MS, HOUR_MS];

/** Failures no retry can fix: the input itself is wrong, or not allowed. */
const PERMANENT = new Set(['invalid_input', 'not_found', 'forbidden', 'unauthenticated']);

/** How long to wait before trying again, or null to give up. */
export function retryWait(code: string, attempts: number): number | null {
  if (PERMANENT.has(code)) return null;
  return WAITS_MS[attempts - 1] ?? null;
}
