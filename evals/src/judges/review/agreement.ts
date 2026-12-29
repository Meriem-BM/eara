import { DIMENSIONS } from '../constants/dimensions.ts';
import type { ResultRun, ReviewFile } from '../schemas/review.ts';
import type { Agreement } from '../types/review.ts';

// How often the judge agrees with a person who graded the same answers. A dimension
// the judge often gets wrong needs a clearer rubric, not more trust.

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
                // A grader says yes or no. The judge's count becomes "nothing unsupported".
                faithful: result.judged.faithful.supported === result.judged.faithful.claims,
              },
              human: { correct: null, complete: null, relevant: null, faithful: null, notes: '' },
            },
          ],
    ),
  };
}
