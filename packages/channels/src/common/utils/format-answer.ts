import type { Answer } from '@eara/core';

/** What Eara says when nothing it can see answers the question. */
export const DONT_KNOW = "I don't know: nothing I can see answers that.";

/** The answer, then each source on its own line: where and when it was said. */
export function formatAnswer(answer: Answer): string {
  if (answer.abstained) return DONT_KNOW;
  const sources = answer.citations.map((citation, index) => {
    const { threadTitle, occurredAt, speaker } = citation.source;
    const where = [threadTitle ?? 'Untitled', occurredAt.toISOString().slice(0, 10), speaker]
      .filter((part) => part !== null)
      .join(', ');
    return `${index + 1}. ${where}: "${citation.quote}"`;
  });
  return sources.length === 0
    ? answer.answer
    : `${answer.answer}\n\nSources:\n${sources.join('\n')}`;
}
