// How much a run may use, and how much it has used.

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

export const NOTHING_SPENT: Spent = {
  steps: 0,
  toolCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  costUsd: null,
  retries: 0,
};

export const BUDGET_REASONS = ['steps', 'tool_calls', 'tokens', 'cost', 'time'] as const;
export type BudgetReason = (typeof BUDGET_REASONS)[number];

/** Whether the run can go on, may only finish, or can't even do that. */
export type BudgetCheck =
  | { verdict: 'open' }
  | { verdict: 'finish_only' | 'exhausted'; reason: BudgetReason };

export function checkBudget(limits: Limits, spent: Spent, deadline: Date, now: Date): BudgetCheck {
  const timeLeft = deadline.getTime() - now.getTime();
  const tokens = spent.inputTokens + spent.outputTokens;

  if (timeLeft <= 0) return { verdict: 'exhausted', reason: 'time' };
  if (spent.steps >= limits.maxSteps) return { verdict: 'exhausted', reason: 'steps' };

  if (spent.steps === limits.maxSteps - 1) return finishOnly('steps');
  if (timeLeft <= limits.reserveMs) return finishOnly('time');
  if (spent.toolCalls >= limits.maxToolCalls) return finishOnly('tool_calls');
  if (tokens >= limits.maxTokens) return finishOnly('tokens');
  if (spent.costUsd !== null && spent.costUsd >= limits.maxCostUsd) return finishOnly('cost');
  return { verdict: 'open' };
}

const finishOnly = (reason: BudgetReason): BudgetCheck => ({ verdict: 'finish_only', reason });
