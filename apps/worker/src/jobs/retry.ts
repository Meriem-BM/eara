import { NOT_YET } from '../common/errors/not-yet.ts';
import { HOUR_MS, MINUTE_MS } from '../common/utils/time.ts';
import { NO_HANDLER } from './run.ts';

/** The wait after each failed try. After the last one, the job is given up. */
const WAITS_MS = [MINUTE_MS / 2, 2 * MINUTE_MS, 10 * MINUTE_MS, HOUR_MS];

/** How often to look whether the service a job needs is set up again. */
const SERVICE_MS = 30 * MINUTE_MS;

/** Failures no retry can fix: the input itself is wrong, or not allowed. */
const PERMANENT = new Set(['invalid_input', 'not_found', 'forbidden', 'unauthenticated']);

/** How long to wait before trying again, or null to give up. */
export function retryWait(code: string, attempts: number): number | null {
  if (code === NO_HANDLER) return SERVICE_MS;
  if (code === NOT_YET) return MINUTE_MS;
  if (PERMANENT.has(code)) return null;
  return WAITS_MS[attempts - 1] ?? null;
}
