import type { Metric } from '../types/metrics.ts';
import type { GradedQuestion } from '../types/scoring.ts';
import { shareRow } from '../utils/rows.ts';

/** The share that was right, then a row for each type of question. */
export const overallAndTypeScores = (name: string, graded: readonly GradedQuestion[]): Metric[] => [
  shareRow(name, rightIn(graded)),
  ...questionTypeScores(graded),
];

/** A row for each type of question, the worst first. */
export const questionTypeScores = (graded: readonly GradedQuestion[]): Metric[] =>
  [...new Set(graded.map(({ type }) => type))]
    .map((type) => shareRow(type, rightIn(graded.filter((one) => one.type === type))))
    .toSorted((a, b) => (a.value ?? 1) - (b.value ?? 1));

const rightIn = (graded: readonly GradedQuestion[]) => graded.map(({ correct }) => correct);
