import { costUsd } from '@eara/prompts';
import { describe, expect, it } from 'vitest';

describe('costUsd', () => {
  const prices = {
    'openai:model-a': { inputPerMillion: 2, cachedInputPerMillion: 0.1, outputPerMillion: 8 },
    'openai:embed-c': { inputPerMillion: 0.02 },
  };

  it('prices input and output tokens per million', () => {
    const tokens = { input: 1_000_000, cachedInput: 0, output: 500_000 };
    expect(costUsd(prices, 'openai:model-a', tokens)).toBe(6);
    expect(costUsd(prices, 'openai:embed-c', { ...tokens, output: 0 })).toBe(0.02);
  });

  it('prices the cached part of the input at the cached rate', () => {
    // 600k uncached at $2 + 400k cached at $0.10 = $1.24.
    const tokens = { input: 1_000_000, cachedInput: 400_000, output: 0 };
    expect(costUsd(prices, 'openai:model-a', tokens)).toBeCloseTo(1.24);
    // No cached rate known: all input at the normal rate.
    expect(costUsd(prices, 'openai:embed-c', tokens)).toBeCloseTo(0.02);
  });

  it('returns undefined for a model without a price', () => {
    const tokens = { input: 10, cachedInput: 0, output: 10 };
    expect(costUsd(prices, 'openai:unknown', tokens)).toBeUndefined();
  });
});
