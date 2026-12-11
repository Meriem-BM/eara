import type { AsOf, QueryPlan } from '@eara/core';

/** The time frame of a question: which versions count, and which period it is about. */
export interface SearchWindow {
  asOf: AsOf;
  from: Date | null;
  to: Date | null;
}

/**
 * The caller's asOf wins over the planner's. A date that isn't in the past means
 * "now": the current view, which also includes records that start later.
 */
export function searchWindow(
  plan: QueryPlan,
  askedAsOf: Date | undefined,
  now: Date,
): SearchWindow {
  const asOf = askedAsOf ?? toDate(plan.timeRef.asOf);
  return {
    asOf: asOf !== null && asOf < now ? asOf : null,
    from: toDate(plan.timeRef.from),
    to: toDate(plan.timeRef.to),
  };
}

const toDate = (iso: string | undefined) => (iso === undefined ? null : new Date(iso));

export const inPeriod = (date: Date, window: SearchWindow) =>
  (window.from === null || date >= window.from) && (window.to === null || date <= window.to);
