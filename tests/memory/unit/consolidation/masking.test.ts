import { maskWords } from '@memory/consolidation/forgetting/masking.ts';
import { expect, it } from 'vitest';

it('covers all of the words, also when one quote is inside another', () => {
  const text = 'the budget is 5000 for Q1, and Lina tells Acme';
  expect(maskWords(text, ['budget is 5000', text])).toBe('█'.repeat(text.length));
});
