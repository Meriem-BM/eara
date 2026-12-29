import { z } from 'zod';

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
      /** Kept for scoring. The review CLI never prints it before the human grades. */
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

const Verdict = z.object({ verdict: z.boolean(), reason: z.string() });

/** The parts of a saved run (evals/results/*.json) that a review needs. */
export const ResultRun = z.object({
  question: z.object({
    id: z.string(),
    question: z.string(),
    tags: z.array(z.string()),
    expected: z.object({ reference: z.string().optional() }),
  }),
  answer: z.string(),
  abstained: z.boolean(),
  judged: z
    .object({
      correct: Verdict,
      complete: Verdict,
      relevant: Verdict,
      faithful: z.object({ supported: z.number(), claims: z.number() }),
    })
    .nullable(),
  shown: z.array(z.object({ firstLine: z.string() })),
});
export type ResultRun = z.infer<typeof ResultRun>;
