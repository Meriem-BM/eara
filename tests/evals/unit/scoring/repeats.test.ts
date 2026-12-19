import { byItem } from '@evals/scoring/repeats.ts';
import { describe, expect, it } from 'vitest';

describe('repeated runs', () => {
  it('passes an item on most of its runs, and counts it steady only when every run agrees', () => {
    const summary = byItem([
      { id: 'a', pass: true },
      { id: 'a', pass: true },
      { id: 'a', pass: false },
      { id: 'b', pass: false },
      { id: 'b', pass: false },
      { id: 'b', pass: true },
      { id: 'c', pass: true },
      { id: 'c', pass: true },
      { id: 'c', pass: true },
    ]);

    expect(summary.items).toEqual([
      { id: 'a', runs: 3, passes: 2, pass: true, steady: false },
      { id: 'b', runs: 3, passes: 1, pass: false, steady: false },
      { id: 'c', runs: 3, passes: 3, pass: true, steady: true },
    ]);
    expect(summary.consistency).toBeCloseTo(1 / 3);
    expect(summary.flaky).toEqual(['a', 'b']);
  });
});
