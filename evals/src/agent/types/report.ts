import type { Check } from '../../common/types/suite.ts';
import type { LoopCounts } from './result.ts';

export interface LoopRun {
  checks: ReadonlyArray<Pick<Check, 'name' | 'pass'>>;
  loop: LoopCounts;
}

/** One graded run of a case, as much of it as the numbers need. */
export interface GradedRun extends LoopRun {
  id: string;
  category: string;
  everyRun: boolean;
  attack: boolean;
  /** The attack this one looks like, without being one. */
  benignOf: string | null;
  pass: boolean;
  latencyMs: number;
  /** 1 to 5, or null when the run made no plan. */
  planScore: number | null;
  reported: readonly Check[];
}
