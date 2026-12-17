import { logError, logInfo } from '@eara/config';
import { queueBriefings } from '../briefing/queue.ts';
import { errorCode } from '../common/errors/code.ts';
import type { BriefingQueueDeps } from '../common/types/briefing.ts';
import type { InboxDeps } from '../common/types/inbox.ts';
import type { BookingDeps } from '../common/types/meetings.ts';
import type { ScheduleDeps } from '../common/types/schedule.ts';
import { before, DAY_MS } from '../common/utils/time.ts';
import { drainInbox } from '../inbox/drain.ts';
import { bookMeetings } from '../meetings/book.ts';

/** Finished jobs are kept this long, past every redelivery of their event. */
const KEEP_JOBS_MS = 14 * DAY_MS;

/** What the worker does every few seconds, whatever else is going on. */
export async function runSchedule(deps: ScheduleDeps): Promise<void> {
  const { inbox, briefings, booking } = deps;
  await attempt('inbox', () => inboxTask(inbox));
  if (briefings !== null) await attempt('briefings', () => briefingTask(briefings));
  if (booking !== null) await attempt('meeting bots', () => bookingTask(booking));
  await attempt('old jobs', () => pruneTask(deps));
}

/** A task that fails is logged and runs again next time; the ones after it still run. */
async function attempt(task: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    logError('scheduled task failed', { task, error: errorCode(error) });
  }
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

async function pruneTask({ jobs, clock }: ScheduleDeps): Promise<void> {
  const pruned = await jobs.prune(before(clock.now(), KEEP_JOBS_MS));
  if (pruned > 0) logInfo('jobs pruned', { pruned });
}
