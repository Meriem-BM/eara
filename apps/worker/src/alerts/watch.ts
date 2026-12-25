import type { Clock, HealthStore } from '@eara/core';
import { before, DAY_MS, MINUTE_MS } from '../common/utils/time.ts';
import { failedJobsText, OVER, type ProblemKind, problemsIn } from './problems.ts';

/** How often the worker looks for trouble. */
export const WATCH_EVERY_MS = 5 * MINUTE_MS;
const FAILURE_WINDOW_MS = 15 * MINUTE_MS;
const REMIND_AFTER_MS = DAY_MS;

export interface WatchDeps {
  health: HealthStore;
  /** Tells the person who runs Eara. Any channel will do. */
  send: (text: string) => Promise<void>;
  /** A day's model cost worth an alert. */
  dailyCostUsd: number;
  clock: Clock;
}

/**
 * One look for trouble. A problem is told when it starts, once a day while it lasts, and
 * when it is over. What was told is only remembered once it was sent, so an alert that
 * couldn't go out is tried again. A restart forgets it, and may repeat one.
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
