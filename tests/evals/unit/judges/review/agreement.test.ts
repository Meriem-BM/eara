import { agreement } from '@evals/judges/review/agreement.ts';
import type { ReviewFile } from '@evals/judges/schemas/review.ts';
import { describe, expect, it } from 'vitest';

const item = (questionId: string, judge: boolean, human: boolean | null) => ({
  questionId,
  question: `${questionId}?`,
  reference: 'ref',
  answer: 'answer',
  shown: [],
  judge: { correct: judge, complete: true, relevant: true, faithful: true },
  human: { correct: human, complete: null, relevant: null, faithful: null, notes: '' },
});

describe('agreement', () => {
  it('counts agreement per dimension, ignoring ungraded items', () => {
    const file: ReviewFile = {
      run: 'run.json',
      items: [item('q1', true, true), item('q2', true, false), item('q3', true, null)],
    };
    const rows = agreement(file);
    expect(rows.find((row) => row.dimension === 'correct')).toEqual({
      dimension: 'correct',
      graded: 2,
      agree: 1,
      disagreements: ['q2'],
    });
    expect(rows.find((row) => row.dimension === 'complete')).toEqual({
      dimension: 'complete',
      graded: 0,
      agree: 0,
      disagreements: [],
    });
  });
});
