import type { CallLog } from '@eara/prompts';
import { SpendingLimitReached } from '@evals/common/errors/spending-limit.ts';
import { createBudget } from '@evals/common/utils/budget.ts';
import { describe, expect, it } from 'vitest';

const call = (costUsd?: number) => ({ model: 'openai:some-model', costUsd }) as CallLog;

describe('createBudget', () => {
  it('stops the run once its calls cost as much as the limit', () => {
    const budget = createBudget(1);

    budget.add(call(0.6));
    expect(() => budget.check()).not.toThrow();

    budget.add(call(0.5));
    expect(() => budget.check()).toThrow(SpendingLimitReached);
  });

  it('refuses to go on after a call whose price is unknown', () => {
    const budget = createBudget(1);
    budget.add(call());

    expect(() => budget.check()).toThrow('openai:some-model has no price');
  });
});
