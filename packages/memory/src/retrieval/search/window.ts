import type { AsOf, QueryPlan } from '@eara/core';

/** When a question is about: how things stood on a day, and the period it asks for. */
export interface SearchWindow {
  asOf: AsOf;
  from: Date | null;
  to: Date | null;
}

/** The caller's date comes before the plan's. One that isn't in the past means now. */
export function searchWindow(
  { timeRef }: QueryPlan,
  askedAsOf: Date | undefined,
  now: Date,
): SearchWindow {
  const asOf = askedAsOf ?? toDate(timeRef.asOf);
  return {
    asOf: asOf !== null && asOf < now ? asOf : null,
    from: toDate(timeRef.from),
    to: toDate(timeRef.to),
  };
}

export const hasPeriod = ({ from, to }: SearchWindow) => from !== null || to !== null;

export const inPeriod = (date: Date, { from, to }: SearchWindow) =>
  (from === null || date >= from) && (to === null || date <= to);

const toDate = (iso: string | undefined) => (iso === undefined ? null : new Date(iso));
