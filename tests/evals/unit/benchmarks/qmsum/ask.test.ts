import { askPair, leakCheckPassed } from '@evals/benchmarks/qmsum/ask.ts';
import { SpendingLimitReached } from '@evals/common/errors/spending-limit.ts';
import type { EvalQuestion } from '@evals/common/schemas/dataset.ts';
import type { EvalWiring } from '@evals/common/types/wiring.ts';
import { createBudget } from '@evals/common/utils/budget.ts';
import { describe, expect, it } from 'vitest';

const question = (id: string): EvalQuestion => ({
  id,
  askedBy: 'Robin Vale',
  question: 'What color is the remote?',
  expected: { answerIncludes: [], citeThreads: [], evidence: [], abstain: false, reference: 'Red' },
  tags: [],
});
const pair = {
  there: question('there'),
  notThere: question('not-there'),
  speakers: ['Marketing'],
};

/** Who is asked, when this is what the model says without the meeting. */
async function askedAfter(recalled: { found: boolean; answer: string }, limitUsd = 1) {
  const models = {
    budget: createBudget(limitUsd),
    answerers: { closedBook: { ask: async () => recalled } },
    judge: {
      gradeAnswer: async ({ answer, reference }: { answer: string; reference: string }) => ({
        correct: { verdict: answer === reference, reason: 'test' },
      }),
    },
  } as unknown as Pick<EvalWiring, 'answerers' | 'budget' | 'judge'>;
  const asked: string[] = [];
  await askPair(models, pair, async ({ id }) => {
    asked.push(id);
  });
  return asked;
}

describe('askPair', () => {
  it('asks neither teammate what the model answers right without the meeting', async () => {
    expect(await askedAfter({ found: true, answer: 'Red' })).toEqual([]);
    expect(await askedAfter({ found: true, answer: 'Blue' })).toEqual(['there', 'not-there']);
    expect(await askedAfter({ found: false, answer: '' })).toEqual(['there', 'not-there']);
  });

  it('stops before paying for a grade once the limit is reached', async () => {
    await expect(askedAfter({ found: true, answer: 'Red' }, 0)).rejects.toThrow(
      SpendingLimitReached,
    );
  });
});

it('the leak check passes only when it ran to the end, checked something and found nothing', () => {
  const complete = { finished: true, checked: 4, leaks: 0 };
  expect(leakCheckPassed(complete)).toBe(true);
  expect(leakCheckPassed({ ...complete, leaks: 1 })).toBe(false);
  expect(leakCheckPassed({ ...complete, finished: false })).toBe(false);
  expect(leakCheckPassed({ ...complete, checked: 0 })).toBe(false);
});
