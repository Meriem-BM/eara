import { logInfo } from '@eara/config';
import { WATCH_EVERY_MS } from '../alerts/watch.ts';
import { queueBriefings } from '../briefing/queue.ts';
import type { BriefingQueueDeps } from '../common/types/briefing.ts';
import type {
  BookingDeps,
  ExpiryDeps,
  InboxDeps,
  Loop,
  ReconcileDeps,
  ScheduleDeps,
} from '../common/types/schedule.ts';
import { before, DAY_MS, HOUR_MS, MINUTE_MS } from '../common/utils/time.ts';
import { drainInbox } from '../inbox/drain.ts';
import { bookMeetings } from '../meetings/book.ts';
import { eraseWhatIsDue } from './expiry.ts';
import { reconcileOperations } from './operations.ts';

/** Finished jobs are kept this long, past every redelivery of their event. */
const KEEP_JOBS_MS = 14 * DAY_MS;

/**
 * What the worker does every few seconds, each in a loop of its own: a slow inbox holds
 * up no booking or briefing. A pass that fails is logged and runs again next time.
 */
export function scheduledLoops(deps: ScheduleDeps, everyMs: number): Loop[] {
  const { inbox, briefings, booking, operations, expiry, alerts } = deps;
  const loop = (name: string, task: () => Promise<void>, wait = everyMs): Loop => ({
    name,
    everyMs: wait,
    pass: async () => {
      await task();
      return false;
    },
  });
  return [
    loop('inbox', () => inboxTask(inbox)),
    ...(briefings === null ? [] : [loop('briefings', () => briefingTask(briefings))]),
    ...(booking === null ? [] : [loop('meeting bots', () => bookingTask(booking))]),
    loop('old jobs', () => pruneTask(deps)),
    loop('crashed jobs', () => deps.crashedJobs.endCrashed(), MINUTE_MS),
    loop('saved runs', () => expireTask(deps)),
    loop('expiry', () => expiryTask(expiry), HOUR_MS),
    loop('alerts', alerts, WATCH_EVERY_MS),
    loop('operations', () => reconcileTask(operations)),
  ];
}

async function inboxTask(inbox: InboxDeps): Promise<void> {
  const started = Date.now();
  const result = await drainInbox(inbox);
  if (result.processed + result.failed === 0) return;
  logInfo('inbox drained', { ...result, ms: Date.now() - started });
}

async function briefingTask(briefings: BriefingQueueDeps): Promise<void> {
  const queued = await queueBriefings(briefings);
  if (queued > 0) logInfo('briefings queued', { queued });
}

async function bookingTask(booking: BookingDeps): Promise<void> {
  const result = await bookMeetings(booking);
  if (result.booked + result.removed > 0) logInfo('meeting bots', { ...result });
}

async function reconcileTask(deps: ReconcileDeps): Promise<void> {
  const result = await reconcileOperations(deps);
  if (result.applied + result.failed + result.left > 0) logInfo('operations reconciled', result);
}

async function expiryTask(deps: ExpiryDeps): Promise<void> {
  const erased = await eraseWhatIsDue(deps);
  if (erased.episodes + erased.answers + erased.people > 0) logInfo('old data erased', erased);
}

async function expireTask({ savedRuns, clock }: ScheduleDeps): Promise<void> {
  const expired = await savedRuns.expireBefore(clock.now());
  if (expired > 0) logInfo('saved runs expired', { expired });
}

async function pruneTask({ oldJobs, clock }: ScheduleDeps): Promise<void> {
  for (const store of oldJobs) {
    const pruned = await store.prune(before(clock.now(), KEEP_JOBS_MS));
    if (pruned > 0) logInfo('jobs pruned', { pruned });
  }
}
