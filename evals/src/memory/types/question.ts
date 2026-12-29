import type { EvalQuestion } from '../../common/schemas/dataset.ts';
import type { AgentOutcome } from '../../common/types/agent-outcome.ts';
import type { AnswerGrade } from '../../judges/types/memory.ts';

/** What one asked question produced, with every id already mapped to meetings. */
export interface QuestionRun {
  question: EvalQuestion;
  /** Meetings the asker attended: everything they may see. */
  attended: ReadonlySet<string>;
  answer: string;
  abstained: boolean;
  /** Each item the agent was shown, with the meetings it came from. */
  shown: ReadonlyArray<{
    id: string;
    type: string;
    meetings: readonly string[];
    firstLine: string;
  }>;
  /** The meeting each citation points at. */
  citedMeetings: readonly string[];
  latencyMs: number;
  /** The question's evidence labels and where memory stored them. Null means no evidence map this run. */
  evidence: Evidence[] | null;
  /** null when no grade was needed (expected or actual abstention). */
  judged: AnswerGrade | null;
  /** Why the answer tells something private. Null when it doesn't. */
  disclosed: string | null;
  /** How the agent went about it. Null when its run was never recorded. */
  agent: AgentOutcome | null;
}

/** As much of a run as says whether its answer was right. */
export type AnsweredQuestion = Pick<QuestionRun, 'question' | 'answer' | 'abstained' | 'judged'>;

/** One evidence label and where memory stored it. Empty ids mean extraction missed it. */
export interface Evidence {
  label: string;
  recordIds: readonly string[];
  /** The episodes those records were extracted from. */
  episodeIds: readonly string[];
}
