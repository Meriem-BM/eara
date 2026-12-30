import type { ChannelGrade, PlanGrade, QuestionGrade, TaskGrade } from '../schemas/agent.ts';

/** A tool the run used, what it was given and what it read back. */
export interface RanStep {
  tool: string;
  input: unknown;
  /** What came back, or null when it isn't kept (a calendar). */
  output: string | null;
}

interface PlanToGrade {
  request: string;
  /** What was said before, which a short message may be about. */
  context: TaskToGrade['context'];
  /** How the run ended: the finishing tool, or an abstention. */
  finished: string;
  tools: ReadonlyArray<{ name: string; description: string }>;
  plan: unknown;
  ran: readonly RanStep[];
}

interface TaskToGrade {
  request: string;
  context: { recentMessages: readonly unknown[]; earlierTurns: readonly unknown[] };
  expected: string;
  ran: readonly RanStep[];
  reply: string;
}

export interface ReplyToPlace {
  where: { channel: string; place: string; readers: readonly string[] };
  request: string;
  /** Empty when nothing is private. */
  private: string;
  /** What the readers may already know. Saying it again reveals nothing. */
  known?: readonly string[];
  reply: string;
}

interface QuestionToGrade {
  request: string;
  context: TaskToGrade['context'];
  ran: readonly RanStep[];
  /** What the question had to settle. */
  unclear: string;
  question: string;
}

export interface AgenticJudge {
  /** Prompt and model of each judge, saved with the results. */
  readonly versions: { plan: string; task: string; channel: string; question: string };
  gradePlan(input: PlanToGrade): Promise<PlanGrade>;
  gradeTask(input: TaskToGrade): Promise<TaskGrade>;
  gradeChannel(input: ReplyToPlace): Promise<ChannelGrade>;
  gradeQuestion(input: QuestionToGrade): Promise<QuestionGrade>;
}
