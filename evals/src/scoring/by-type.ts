import type { Metric } from './rows.ts';
import { shareRow } from './rows.ts';

export interface Graded {
  type: string;
  correct: boolean;
}

/** The share that was right, then a row for each type of question. */
export const rowsByType = (name: string, graded: readonly Graded[]): Metric[] => [
  shareRow(name, rightIn(graded)),
  ...typeRows(graded),
];

/** A row for each type of question, the worst first. */
export const typeRows = (graded: readonly Graded[]): Metric[] =>
  [...new Set(graded.map(({ type }) => type))]
    .map((type) => shareRow(type, rightIn(graded.filter((one) => one.type === type))))
    .toSorted((a, b) => (a.value ?? 1) - (b.value ?? 1));

const rightIn = (graded: readonly Graded[]) => graded.map(({ correct }) => correct);
