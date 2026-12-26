import type { EvalQuestion } from './questions.ts';

/**
 * `--only a,b`: questions whose id or one of whose tags is listed. Every name must
 * match something, so a typo fails loudly instead of running an empty set.
 */
export function selectQuestions(
  questions: readonly EvalQuestion[],
  only: readonly string[],
): EvalQuestion[] {
  if (only.length === 0) return [...questions];
  const matches = (question: EvalQuestion, name: string) =>
    question.id === name || question.tags.includes(name);
  const unknown = only.filter((name) => !questions.some((question) => matches(question, name)));
  if (unknown.length > 0) {
    throw new Error(`--only: no question has the id or tag ${unknown.join(', ')}`);
  }
  return questions.filter((question) => only.some((name) => matches(question, name)));
}
