import type { ResultRun } from '../schemas/review.ts';

// Choosing which answers a person grades by hand, to check the judge against.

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
