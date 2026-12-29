import type { BudgetReason } from '../constants/budget.ts';

/**
 * How much one run may use. The end is kept for finishing, so a run always ends with a reply
 * and is never cut off.
 */
export interface Limits {
  maxSteps: number;
  timeMs: number;
  maxCallsPerStep: number;
  /** For the whole run. */
  maxToolCalls: number;
  /** Input and output together, for the whole run. */
  maxTokens: number;
  maxCostUsd: number;
  /** About how much the model reads at one step. Older tool results are shortened to fit. */
  contextTokens: number;
  /** How much of one tool result we show the model, in characters. */
  resultChars: number;
  /** The part of `timeMs` kept for the last step. */
  reserveMs: number;
  /** How many steps in a row may find nothing new before we tell the model it is stuck. */
  stallSteps: number;
  /** How many times failed reads may be tried again, for the whole run. */
  maxRetries: number;
}

export interface Spent {
  steps: number;
  toolCalls: number;
  inputTokens: number;
  outputTokens: number;
  /** Null until we know the price of a step. */
  costUsd: number | null;
  /** Reads tried again after a short outage. */
  retries: number;
}

/** Whether the run can go on, may only finish, or can't even do that. */
export type BudgetCheck =
  { verdict: 'open' } | { verdict: 'finish_only' | 'exhausted'; reason: BudgetReason };
