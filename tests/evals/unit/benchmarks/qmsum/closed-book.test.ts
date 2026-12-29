import { knownBefore } from '@evals/benchmarks/qmsum/closed-book.ts';
import type { EvalWiring } from '@evals/common/types/wiring.ts';
import { expect, it } from 'vitest';

const question = {
  question: 'What color is the remote?',
  expected: { answerIncludes: [], citeThreads: [], evidence: [], abstain: false, reference: 'Red' },
};

const known = (recalled: { found: boolean; answer: string }) =>
  knownBefore(
    {
      answerers: { closedBook: { ask: async () => recalled } },
      judge: {
        gradeAnswer: async ({ answer, reference }: { answer: string; reference: string }) => ({
          correct: { verdict: answer === reference, reason: 'test' },
        }),
      },
    } as unknown as Pick<EvalWiring, 'answerers' | 'judge'>,
    question,
    ['Marketing'],
  );

it('a question was known before only when the model answers it right without the meeting', async () => {
  expect(await known({ found: true, answer: 'Red' })).toBe(true);
  expect(await known({ found: true, answer: 'Blue' })).toBe(false);
  expect(await known({ found: false, answer: '' })).toBe(false);
});
