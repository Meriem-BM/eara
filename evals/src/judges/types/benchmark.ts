import type { LongMemItem } from '../../benchmarks/schemas/longmemeval.ts';

export interface AuthorsJudges {
  /** Saved with a run's results. */
  readonly versions: { longMemEval: string; groupMemBench: string };
  longMemEval(item: LongMemItem, answer: string): Promise<boolean>;
  groupMemBench(asked: { question: string; answer: string }, answer: string): Promise<boolean>;
}
