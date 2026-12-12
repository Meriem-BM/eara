import { z } from 'zod';

// Choosing which answers a person grades by hand, to check the judge against.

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

/** Answered, graded runs: one per tag first (in tag order), then by question id, up to max. */
export function pickForReview(runs: readonly ResultRun[], max = 30): ResultRun[] {
  const graded = runs.filter((run) => !run.abstained && run.judged !== null);
  const picked: ResultRun[] = [];
  for (const tag of new Set(graded.flatMap((run) => run.question.tags))) {
    if (picked.some((run) => run.question.tags.includes(tag))) continue;
    const first = graded.find((run) => run.question.tags.includes(tag));
    if (first !== undefined) picked.push(first);
  }
  const rest = graded
    .filter((run) => !picked.includes(run))
    .sort((a, b) => a.question.id.localeCompare(b.question.id));
  return [...picked, ...rest].slice(0, max);
}
