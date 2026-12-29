import { pickForReview } from '@evals/judges/review/pick.ts';
import type { ResultRun } from '@evals/judges/schemas/review.ts';
import { describe, expect, it } from 'vitest';

const verdict = { verdict: true, reason: 'ok' };
const result = (id: string, tags: string[], overrides: Partial<ResultRun> = {}): ResultRun => ({
  question: { id, question: `${id}?`, tags, expected: { reference: 'ref' } },
  answer: 'an answer',
  abstained: false,
  judged: {
    correct: verdict,
    complete: verdict,
    relevant: verdict,
    faithful: { supported: 1, claims: 1 },
  },
  shown: [{ firstLine: 'Decision: something' }],
  ...overrides,
});

describe('pickForReview', () => {
  it('picks one question per tag before filling up, at most max', () => {
    const runs = [
      result('a1', ['current']),
      result('a2', ['current']),
      result('b1', ['history']),
      result('c1', ['private']),
    ];
    expect(pickForReview(runs, 3).map((run) => run.question.id)).toEqual(['a1', 'b1', 'c1']);
    expect(pickForReview(runs, 30).map((run) => run.question.id)).toEqual(['a1', 'b1', 'c1', 'a2']);
  });

  it('skips abstained and ungraded runs', () => {
    const runs = [
      result('a1', ['current'], { abstained: true }),
      result('a2', ['current'], { judged: null }),
      result('a3', ['current']),
    ];
    expect(pickForReview(runs).map((run) => run.question.id)).toEqual(['a3']);
  });
});
