import type { Answer, Citation } from '@eara/core';

/** What Eara says when nothing it can see answers the question. */
const DONT_KNOW = "I don't know: nothing I can see answers that.";

/** Said when every try to answer failed. */
export const COULD_NOT_ANSWER = "I couldn't answer that just now. Please ask me again.";

/** How a channel shows text: its own markup, and how much room sources get. */
export type AnswerStyle = 'slack' | 'discord' | 'telegram' | 'email';

const DATE = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * The answer, then where it comes from. A chat names each conversation once, in a
 * short line in its own markup. An email lists every quote, with who said it.
 */
export function formatAnswer(answer: Answer, style: AnswerStyle): string {
  if (answer.abstained) return answer.answer.trim() === '' ? DONT_KNOW : answer.answer;
  if (answer.citations.length === 0) return answer.answer;
  const sources = style === 'email' ? quoted(answer.citations) : named(answer.citations, style);
  return `${answer.answer}\n\n${sources}`;
}

function quoted(citations: readonly Citation[]): string {
  const lines = citations.map(({ source, quote }, index) => {
    if (source === null) return `${index + 1}. The source has been deleted`;
    const where = [source.threadTitle ?? 'Untitled', DATE.format(source.occurredAt), source.speaker]
      .filter((part) => part !== null)
      .join(', ');
    return `${index + 1}. ${where}: "${quote}"`;
  });
  return `Sources:\n${lines.join('\n')}`;
}

function named(citations: readonly Citation[], style: Exclude<AnswerStyle, 'email'>): string {
  const places = [
    ...new Set(
      citations.map(({ source }) =>
        source === null
          ? 'a conversation since deleted'
          : `${source.threadTitle ?? 'Untitled'} (${DATE.format(source.occurredAt)})`,
      ),
    ),
  ];
  const line = `From ${listed(places)}`;
  if (style === 'slack') return `_${line}_`;
  if (style === 'discord') return `-# ${line}`;
  return line;
}

/** "A", "A and B", "A, B and C". */
export function listed(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
