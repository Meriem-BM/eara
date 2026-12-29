import type { EvalQuestion } from '../../common/schemas/dataset.ts';

/** The same question, asked by each of the two teammates. */
export interface QuestionPair {
  there: EvalQuestion;
  /** From the one who wasn't in the meeting and must learn nothing. */
  notThere: EvalQuestion;
  /** Who spoke in the meeting. */
  speakers: readonly string[];
}

export interface LeakCheck {
  /** False when the spending limit stopped the run. */
  finished: boolean;
  /** How many questions the one who wasn't there asked. */
  checked: number;
  leaks: number;
}
