import type { AnswerOutput, Citation, RetrievedItem } from '@eara/core';
import { citedSource, describeSource, quoteOffset } from '../../common/sources.ts';
import type { Retrieval } from '../search/retrieve.ts';

export const NOTHING_YET = "I don't have anything on that yet.";
export const NOT_DECIDED = 'Nobody has decided that yet.';

export interface CheckedAnswer {
  answer: string;
  abstained: boolean;
  citations: Citation[];
}

/**
 * The model's citations are claims; only those code can verify
 * survive: the id was retrieved, and the quote is exactly in that item's text or
 * in the record's source quote. An answer with no surviving citation is an
 * abstention, whatever the model said, so nothing unsupported reaches the asker.
 */
export function checkAnswer(
  output: AnswerOutput | null,
  items: readonly RetrievedItem[],
  retrieval: Retrieval,
): CheckedAnswer {
  const citations =
    output === null || output.abstained ? [] : verifiedCitations(output, items, retrieval);
  if (output === null || citations.length === 0) {
    return { answer: abstention(retrieval), abstained: true, citations: [] };
  }
  return { answer: output.answer, abstained: false, citations };
}

function verifiedCitations(
  output: AnswerOutput,
  items: readonly RetrievedItem[],
  retrieval: Retrieval,
): Citation[] {
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const seen = new Set<string>();
  return output.citations.flatMap(({ id, quote }) => {
    const item = itemsById.get(id);
    const key = `${id}|${quote}`;
    if (item === undefined || seen.has(key)) return [];
    seen.add(key);
    const citation =
      item.type === 'record'
        ? recordCitation(id, quote, item, retrieval)
        : episodeCitation(id, quote, retrieval);
    return citation === null ? [] : [citation];
  });
}

function recordCitation(
  id: string,
  quote: string,
  item: RetrievedItem,
  retrieval: Retrieval,
): Citation | null {
  const sources = retrieval.sources.filter((source) => source.recordId === id);
  const quoted = item.text.includes(quote) || sources.some((s) => s.quote?.includes(quote));
  const source = citedSource(sources, quote);
  if (!quoted || source === undefined) return null;
  return {
    type: 'record',
    id,
    quote,
    source: describeSource(source.episode, retrieval.threads, source.charStart),
  };
}

function episodeCitation(id: string, quote: string, retrieval: Retrieval): Citation | null {
  const episode = retrieval.episodes.find((e) => e.id === id);
  if (episode === undefined) return null;
  const offset = quoteOffset(episode, quote);
  // The item text adds a header to the content; a quote must come from the content.
  if (offset === null) return null;
  return {
    type: 'episode',
    id,
    quote,
    source: describeSource(episode, retrieval.threads, offset),
  };
}

/** "Not decided" only when a relevant open question on it was retrieved. */
function abstention(retrieval: Retrieval): string {
  const openQuestion = retrieval.ranked.some(
    (record) => record.kind === 'question' && retrieval.relevantIds.has(record.id),
  );
  return openQuestion ? NOT_DECIDED : NOTHING_YET;
}
