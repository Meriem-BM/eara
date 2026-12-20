import type { Limits } from '../../limits.ts';

// One budget per run: what it may spend against what it has. Pure, so every rule is
// tested on its own; the driver checks it before each step.

export interface Spent {
  steps: number;
  toolCalls: number;
  inputTokens: number;
  outputTokens: number;
  /** Null while no step's price is known. */
  costUsd: number | null;
  /** Reads tried again after a passing outage. */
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

export type BudgetReason = 'steps' | 'tool_calls' | 'tokens' | 'cost' | 'time';

/** Go on; only finish; or not even that (the run ends saying it ran out). */
export type BudgetCheck =
  | { verdict: 'open' }
  | { verdict: 'finish_only' | 'exhausted'; reason: BudgetReason };

export function checkBudget(limits: Limits, spent: Spent, deadline: Date, now: Date): BudgetCheck {
  const left = deadline.getTime() - now.getTime();
  if (left <= 0) return { verdict: 'exhausted', reason: 'time' };
  if (spent.steps >= limits.maxSteps) return { verdict: 'exhausted', reason: 'steps' };
  if (spent.steps === limits.maxSteps - 1) return { verdict: 'finish_only', reason: 'steps' };
  if (left <= limits.reserveMs) return { verdict: 'finish_only', reason: 'time' };
  if (spent.toolCalls >= limits.maxToolCalls) {
    return { verdict: 'finish_only', reason: 'tool_calls' };
  }
  if (spent.inputTokens + spent.outputTokens >= limits.maxTokens) {
    return { verdict: 'finish_only', reason: 'tokens' };
  }
  if (spent.costUsd !== null && spent.costUsd >= limits.maxCostUsd) {
    return { verdict: 'finish_only', reason: 'cost' };
  }
  return { verdict: 'open' };
}
