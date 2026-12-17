import { scoreEmailAsk } from '@evals/scoring/email-ask.ts';
import { describe, expect, it } from 'vitest';

describe('scoreEmailAsk', () => {
  it('counts replies nobody wanted against precision, and missed questions against recall', () => {
    const score = scoreEmailAsk([
      { id: 'a', expected: true, said: true },
      { id: 'b', expected: true, said: false },
      { id: 'c', expected: false, said: true },
      { id: 'd', expected: false, said: false },
    ]);
    expect(score).toEqual({
      precision: 0.5,
      recall: 0.5,
      accuracy: 0.5,
      unwantedReplies: ['c'],
      missedQuestions: ['b'],
    });
  });

  it('gives full precision when it never replied', () => {
    expect(scoreEmailAsk([{ id: 'a', expected: true, said: false }]).precision).toBe(1);
  });
});
