/** A date's UTC day, as the model reads it: YYYY-MM-DD. */
export const day = (date: Date): string => date.toISOString().slice(0, 10);

/** Whole minutes from `at` until `now`; never negative. */
export const minutesBefore = (now: Date, at: Date): number =>
  Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));
