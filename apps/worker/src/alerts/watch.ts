import { before, DAY_MS, MINUTE_MS } from '../common/utils/time.ts';
import { failedJobsText, OVER, problemsIn } from './problems.ts';
import type { ProblemKind, WatchDeps } from './types/alerts.ts';

/** How often the worker looks for trouble. */
export const WATCH_EVERY_MS = 5 * MINUTE_MS;
const FAILURE_WINDOW_MS = 15 * MINUTE_MS;
const REMIND_AFTER_MS = DAY_MS;

/**
 * One look for trouble. A problem is told when it starts, once a day while it lasts, and when it is
 * over. It is only remembered once sent, so an alert that couldn't go out is tried again. A restart
 * may repeat one.
 */
export function createWatch({ health, send, dailyCostUsd, clock }: WatchDeps): () => Promise<void> {
  const told = new Map<ProblemKind, Date>();
  let jobsSeenUntil = before(clock.now(), WATCH_EVERY_MS);
  let readings: Array<{ at: Date; failures: number }> = [];

  return async () => {
    const now = clock.now();
    const state = await health.read(now);
    const failedJobs = failedJobsText(await health.failedJobs(jobsSeenUntil, now));

    readings.push({ at: now, failures: state.modelFailures });
    readings = readings.filter(({ at }) => at >= before(now, FAILURE_WINDOW_MS));
    const recentFailures = state.modelFailures - (readings[0]?.failures ?? state.modelFailures);

    const problems = problemsIn(state, { now, recentFailures, dailyCostUsd });
    const due = problems.filter(({ kind }) => {
      const last = told.get(kind);
      return last === undefined || last <= before(now, REMIND_AFTER_MS);
    });
    const over = [...told.keys()].filter((kind) => !problems.some((one) => one.kind === kind));

    const lines = [failedJobs, ...due.map(({ text }) => text), ...over.map((kind) => OVER[kind])];
    const said = lines.filter((line) => line !== null);
    if (said.length > 0) await send(said.join('\n'));

    jobsSeenUntil = now;
    for (const { kind } of due) told.set(kind, now);
    for (const kind of over) told.delete(kind);
  };
}
