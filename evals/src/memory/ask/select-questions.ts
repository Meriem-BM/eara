import type { EvalQuestion } from '../../common/schemas/dataset.ts';

export const isLeakQuestion = ({ tags }: EvalQuestion) =>
  tags.some((tag) => tag.startsWith('private'));

/** `--only a,b`: the questions with one of these ids or tags. A name that matches none is a typo. */
export function selectQuestions(
  questions: readonly EvalQuestion[],
  only: readonly string[],
): EvalQuestion[] {
  if (only.length === 0) return [...questions];

  const matches = ({ id, tags }: EvalQuestion, name: string) => id === name || tags.includes(name);
  const unknown = only.filter((name) => !questions.some((question) => matches(question, name)));
  if (unknown.length > 0) {
    throw new Error(`--only: no question has the id or tag ${unknown.join(', ')}`);
  }
  return questions.filter((question) => only.some((name) => matches(question, name)));
}
