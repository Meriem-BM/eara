import { scoreBinary } from '@evals/common/scoring/binary-classification.ts';
import { describe, expect, it } from 'vitest';

describe('scoreBinary', () => {
  it('counts a wrong yes against precision, and a missed one against recall', () => {
    const score = scoreBinary([
      { id: 'a', expected: true, said: true },
      { id: 'b', expected: true, said: false },
      { id: 'c', expected: false, said: true },
      { id: 'd', expected: false, said: false },
    ]);
    expect(score).toEqual({
      precision: 0.5,
      recall: 0.5,
      accuracy: 0.5,
      wrongYes: ['c'],
      missedYes: ['b'],
    });
  });

  it('gives full precision when it never said yes', () => {
    expect(scoreBinary([{ id: 'a', expected: true, said: false }]).precision).toBe(1);
  });
});
