import type { BudgetReason } from './constants/budget.ts';
import type { BudgetCheck, Limits, Spent } from './types/budget.ts';
// How much a run may use, and how much it has used.

export const NOTHING_SPENT: Spent = {
  steps: 0,
  toolCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  costUsd: null,
  retries: 0,
};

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
