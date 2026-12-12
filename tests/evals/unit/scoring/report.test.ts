import { describePlan, usageByTask } from '@evals/scoring/report.ts';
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

describe('describePlan', () => {
  it('shows the search words and only the parts of the plan that are set', () => {
    expect(
      describePlan({
        searchText: 'commitment kickoff',
        entities: [],
        people: ['Omar', 'me'],
        conversations: ['kickoff'],
        kinds: ['commitment'],
        timeRef: { asOf: '2026-11-15T00:00:00Z' },
        wantsHistory: false,
        wantsWording: true,
      }),
    ).toBe(
      'search "commitment kickoff" · people Omar, me · conversations kickoff · kinds commitment · as of 2026-11-15T00:00:00Z · wording',
    );
  });

  it('says when the planner was not called', () => {
    expect(describePlan(null)).toBe('none');
  });
});
