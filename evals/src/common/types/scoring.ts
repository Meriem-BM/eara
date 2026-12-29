/** One labelled example: the right answer to its yes-or-no question, and what a model said. */
export interface BinaryRun {
  id: string;
  expected: boolean;
  said: boolean;
}

export interface BinaryScore {
  /** Of the times it said yes, the share that was right. */
  precision: number;
  /** Of the times yes was right, the share it said so. */
  recall: number;
  accuracy: number;
  /** It said yes and shouldn't have. */
  wrongYes: string[];
  /** It should have said yes and didn't. */
  missedYes: string[];
}

export interface BinaryTargets {
  precision: number;
  recall: number;
  /** What a wrong yes and a missed yes mean here, in the report's words. */
  wrongYes: string;
  missedYes: string;
}

export interface Comparison {
  rows: Array<{ name: string; baseline: number | null; current: number | null }>;
  failures: string[];
}

export interface Usage {
  calls: number;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** Which results a run makes: the memory questions, or the agentic cases. */
export type Suite = 'memory' | 'agentic';

export interface GradedQuestion {
  type: string;
  correct: boolean;
}
