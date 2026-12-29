import type { Metric } from './rows.ts';
import { shareRow } from './rows.ts';

export interface Graded {
  type: string;
  correct: boolean;
}

/** The share that was right, then a row for each type of question, worst first. */
export function rowsByType(name: string, graded: readonly Graded[]): Metric[] {
  const rightIn = (list: readonly Graded[]) => list.map(({ correct }) => correct);
  const types = [...new Set(graded.map(({ type }) => type))]
    .map((type) => shareRow(type, rightIn(graded.filter((one) => one.type === type))))
    .toSorted((a, b) => (a.value ?? 1) - (b.value ?? 1));
  return [shareRow(name, rightIn(graded)), ...types];
}
