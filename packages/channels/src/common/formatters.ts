import type { Answer, Citation, MemoryCitation } from '@eara/core';

// How what Eara says is written out: answers with their sources, lists and long messages.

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
 * short line in its own markup, and each web page by its link. An email lists every quote,
 * with who said it.
 */
export function formatAnswer(answer: Answer, style: AnswerStyle): string {
  if (answer.abstained) return answer.answer.trim() === '' ? DONT_KNOW : answer.answer;
  if (answer.citations.length === 0) return answer.answer;
  const sources = style === 'email' ? quoted(answer.citations) : named(answer.citations, style);
  return `${answer.answer}\n\n${sources}`;
}

function quoted(citations: readonly Citation[]): string {
  const lines = citations.map((citation, index) => {
    if (citation.type === 'web') {
      return `${index + 1}. ${citation.url} "${citation.quote.replace(/\s+/g, ' ')}"`;
    }
    const { source, quote } = citation;
    if (source === null) return `${index + 1}. The source has been deleted`;
    const where = [source.threadTitle ?? 'Untitled', DATE.format(source.occurredAt), source.speaker]
      .filter((part) => part !== null)
      .join(', ');
    return `${index + 1}. ${where}: "${quote}"`;
  });
  return `Sources:\n${lines.join('\n')}`;
}

function named(citations: readonly Citation[], style: Exclude<AnswerStyle, 'email'>): string {
  const remembered = citations.filter((citation) => citation.type !== 'web');
  const links = [...new Set(citations.flatMap((each) => (each.type === 'web' ? [each.url] : [])))];
  return [
    remembered.length === 0 ? null : conversations(remembered, style),
    // Each on its own line, so an app can't take a comma for part of the link.
    links.length === 0 ? null : `From the web:\n${links.join('\n')}`,
  ]
    .filter((part) => part !== null)
    .join('\n');
}

function conversations(
  citations: readonly MemoryCitation[],
  style: Exclude<AnswerStyle, 'email'>,
): string {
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

/**
 * The text in messages of at most `maxLength`: split at line breaks, a too-long line cut.
 * Never an empty one, since the chat apps refuse it.
 */
export function splitText(text: string, maxLength: number): string[] {
  const [first = '', ...rest] = text.split('\n').flatMap((line) => cut(line, maxLength));
  const parts: string[] = [];
  let current = first;
  for (const line of rest) {
    if (current.length + 1 + line.length <= maxLength) {
      current = `${current}\n${line}`;
    } else {
      parts.push(current);
      current = line;
    }
  }
  return [...parts, current].filter((part) => part.trim() !== '');
}

function cut(line: string, maxLength: number): string[] {
  const pieces: string[] = [];
  let from = 0;
  do {
    const piece = line.slice(from, from + maxLength);
    // Half an emoji at the end goes to the next piece, with its other half.
    const whole = from + piece.length < line.length ? piece.replace(/[\uD800-\uDBFF]$/, '') : piece;
    pieces.push(whole);
    from += whole.length;
  } while (from < line.length);
  return pieces;
}
