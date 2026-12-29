import { createKeywordSearch } from '@evals/benchmarks/groupmembench/keyword-search.ts';
import { expect, it } from 'vitest';

it('finds the texts that share the rarest words with the question, best first', () => {
  const search = createKeywordSearch([
    'the budget is approved',
    'the launch moved to May',
    'the budget for the launch is late',
    'the lunch is late',
    'the office is closed',
  ]);

  expect(search('Has the launch moved?', 2)).toEqual([1, 2]);
});
