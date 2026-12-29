import type { Metric } from '../types/metrics.ts';
import { rangeOf, share } from './numbers.ts';

// The three kinds of row a report has.

/** A number that is only reported: nothing fails on it. */
export const reported = (name: string, value: number | null): Metric => ({
  name,
  value,
  target: 'report',
  passed: null,
});

/** The share that was right, with how sure that is. Null when there was nothing to measure. */
export function shareRow(name: string, right: readonly boolean[]): Metric {
  const value = share(right);
  const row = reported(name, value);
  return value === null ? row : { ...row, range: rangeOf(value, right.length) };
}

/** A share, measured on so many items, that must reach its target. */
export const atLeast = (
  name: string,
  value: number | null,
  target: number,
  items: number,
): Metric => ({
  name,
  value,
  ...(value === null || items === 0 ? {} : { range: rangeOf(value, items) }),
  target: `>= ${target * 100}%`,
  passed: value === null ? null : value >= target,
});
