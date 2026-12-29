import type { CallLog } from '@eara/prompts';
import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import type { Graded, Outcome, SuiteSpec } from '../../common/types/suite.ts';
import type { QuestionRun } from './question.ts';

export type QuestionOutcome = Outcome<EvalQuestion, QuestionRun, Graded>;

export interface MemorySuite {
  spec: SuiteSpec<EvalQuestion, QuestionRun, Graded>;
  /** Every model call made asking and judging, for the report. */
  calls: { ask: CallLog[]; judge: CallLog[] };
}
