import { COST_AND_SPEED } from './charts/cost-and-speed.ts';
import { FINISHES } from './charts/finishes.ts';
import { LOOP } from './charts/loop.ts';
import { MEMORY } from './charts/memory.ts';
import { RIGHT } from './charts/right.ts';
import type { Chart, Filter } from './types/chart.ts';

// Eara's dashboard: what each chart shows. The names of scores and observations are the ones
// the files in langfuse/ send. To see one company, filter the dashboard by its tag, company:<id>.

export const CHARTS: readonly Chart[] = [
  ...RIGHT,
  ...FINISHES,
  ...LOOP,
  ...MEMORY,
  ...COST_AND_SPEED,
];

/** Evals send their runs to the same project. They aren't live. */
export const LIVE_ONLY: Filter = {
  column: 'environment',
  operator: 'none of',
  type: 'stringOptions',
  value: ['eval'],
};
