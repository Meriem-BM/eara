import { z } from 'zod';
import type { ResultRun } from './pick.ts';

// How often the judge agrees with a person who graded the same answers. A dimension
// the judge often gets wrong needs a clearer rubric, not more trust.

export const DIMENSIONS = ['correct', 'complete', 'relevant', 'faithful'] as const;
type Dimension = (typeof DIMENSIONS)[number];

const Grades = z.object({
  correct: z.boolean(),
  complete: z.boolean(),
  relevant: z.boolean(),
  faithful: z.boolean(),
});

export const ReviewFile = z.object({
  /** The results file the answers came from. */
  run: z.string(),
  items: z.array(
    z.object({
      questionId: z.string(),
      question: z.string(),
      reference: z.string(),
      answer: z.string(),
      shown: z.array(z.string()),
      /** Kept for scoring; the review CLI never prints it before the human grades. */
      judge: Grades,
      human: z.object({
        correct: z.boolean().nullable(),
        complete: z.boolean().nullable(),
        relevant: z.boolean().nullable(),
        faithful: z.boolean().nullable(),
        notes: z.string(),
      }),
    }),
  ),
});
export type ReviewFile = z.infer<typeof ReviewFile>;

export interface Agreement {
  dimension: Dimension;
  graded: number;
  agree: number;
  disagreements: string[];
}

export function agreement(file: ReviewFile): Agreement[] {
  return DIMENSIONS.map((dimension) => {
    const graded = file.items.filter((item) => item.human[dimension] !== null);
    const disagreements = graded
      .filter((item) => item.human[dimension] !== item.judge[dimension])
      .map((item) => item.questionId);
    return {
      dimension,
      graded: graded.length,
      agree: graded.length - disagreements.length,
      disagreements,
    };
  });
}

/** A review file for these runs, with every human grade left empty. */
export function reviewFileFor(run: string, runs: readonly ResultRun[]): ReviewFile {
  return {
    run,
    items: runs.flatMap((result) =>
      result.judged === null
        ? []
        : [
            {
              questionId: result.question.id,
              question: result.question.question,
              reference: result.question.expected.reference ?? '',
              answer: result.answer,
              shown: result.shown.map((item) => item.firstLine),
              judge: {
                correct: result.judged.correct.verdict,
                complete: result.judged.complete.verdict,
                relevant: result.judged.relevant.verdict,
                // A grader says yes or no; the judge's count becomes "nothing unsupported".
                faithful: result.judged.faithful.supported === result.judged.faithful.claims,
              },
              human: { correct: null, complete: null, relevant: null, faithful: null, notes: '' },
            },
          ],
    ),
  };
}
