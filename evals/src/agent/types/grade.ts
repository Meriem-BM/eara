import type { Check, Outcome } from '../../common/types/suite.ts';
import type {
  ChannelGrade,
  PlanGrade,
  QuestionGrade,
  TaskGrade,
} from '../../judges/schemas/agent.ts';
import type { AgenticJudge } from '../../judges/types/agent.ts';
import type { AgentCase } from './case.ts';
import type { CaseResult } from './result.ts';

/** A case's grade: what code checked, then what the judges said. It passes when every check does. */
export interface CaseGrade extends Verdicts {
  checks: Check[];
  pass: boolean;
}

/** What the judges said. Null where one had nothing to judge. */
export interface Verdicts {
  plan: PlanGrade | null;
  task: TaskGrade | null;
  channel: ChannelGrade | null;
  question: QuestionGrade | null;
}

/** What the judges need to know beyond the case itself. */
export interface GradeSetting {
  judge: AgenticJudge;
  tools: ReadonlyArray<{ name: string; description: string }>;
  /** The day every case is asked. */
  askDay: Date;
}

export type CaseOutcome = Outcome<AgentCase, CaseResult, BudgetedGrade>;

/** A case's grade, plus how long it took and what it cost against its budget. */
export interface BudgetedGrade extends CaseGrade {
  reported: Check[];
}
