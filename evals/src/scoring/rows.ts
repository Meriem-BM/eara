import { rangeOf } from './range.ts';

/** One row of a report. */
export interface Metric {
  name: string;
  value: number | null;
  target: string;
  passed: boolean | null;
  /** Where a share really lies, given how few items it was measured on. */
  range?: readonly [number, number];
}

/** A number that is only reported: nothing fails on it. */
export const reported = (name: string, value: number | null): Metric => ({
  name,
  value,
  target: 'report',
  passed: null,
});

/** The share that was right, with how sure that is. Null when there was nothing to measure. */
export function shareRow(name: string, right: readonly boolean[]): Metric {
  if (right.length === 0) return reported(name, null);
  const share = right.filter(Boolean).length / right.length;
  return { ...reported(name, share), range: rangeOf(share, right.length) };
}
