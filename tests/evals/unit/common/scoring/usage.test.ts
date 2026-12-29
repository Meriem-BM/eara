import { usageByTask } from '@evals/common/scoring/usage.ts';
import { formatMetric } from '@evals/common/utils/format.ts';
import { describe, expect, it } from 'vitest';

const call = (task: string, costUsd: number) => ({
  task,
  model: 'openai:m',
  inputTokens: 100,
  cachedInputTokens: 10,
  outputTokens: 20,
  latencyMs: 5,
  costUsd,
});

it('writes counts as counts, and shares as percents', () => {
  expect(formatMetric('lookups per case', 2.5)).toBe('2.50');
  expect(formatMetric('latency p50 (ms)', 900)).toBe('900');
  expect(formatMetric('pass rate', 0.5)).toBe('50.0%');
});

describe('usageByTask', () => {
  it('adds up calls, tokens and cost for each task', () => {
    expect(usageByTask([call('extract', 0.5), call('resolve', 0.1), call('resolve', 0.2)])).toEqual(
      {
        extract: {
          calls: 1,
          inputTokens: 100,
          cachedInputTokens: 10,
          outputTokens: 20,
          costUsd: 0.5,
        },
        resolve: {
          calls: 2,
          inputTokens: 200,
          cachedInputTokens: 20,
          outputTokens: 40,
          costUsd: expect.closeTo(0.3, 10),
        },
      },
    );
  });
});
