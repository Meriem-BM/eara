import type { Answer, Citation, MemoryCitation } from '@eara/core';
import { listed } from './utils/text.ts';

// How what Eara says is written out: answers with their sources, lists and long messages.

/** What Eara says when nothing it can see answers the question. */
const DONT_KNOW = "I don't know: nothing I can see answers that.";

/** Said when every try to answer failed. */
export const COULD_NOT_ANSWER = "I couldn't answer that just now. Please ask me again.";

/** How a channel shows text: its own markup, and how much room sources get. */
type AnswerStyle = 'slack' | 'discord' | 'telegram' | 'email';

const DATE = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

/** The answer, then where it comes from: a short line in a chat, each person's words in an email. */
export function formatAnswer(answer: Answer, style: AnswerStyle): string {
  if (answer.abstained) return answer.answer.trim() === '' ? DONT_KNOW : answer.answer;
  if (answer.citations.length === 0) return answer.answer;
  const sources = style === 'email' ? quoted(answer.citations) : named(answer.citations, style);
  return `${answer.answer}\n\n${sources}`;
}

function quoted(citations: readonly Citation[]): string {
  const sources = citations.map((citation) => {
    if (citation.type === 'web') {
      return `${citation.url} "${citation.quote.replace(/\s+/g, ' ')}"`;
    }
    const { source, quote, said = quote } = citation;
    if (source === null) return 'The source has been deleted';
    const where = [source.threadTitle ?? 'Untitled', DATE.format(source.occurredAt), source.speaker]
      .filter((part) => part !== null)
      .join(', ');
    return `${where}: "${said}"`;
  });
  const lines = [...new Set(sources)].map((source, index) => `${index + 1}. ${source}`);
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
