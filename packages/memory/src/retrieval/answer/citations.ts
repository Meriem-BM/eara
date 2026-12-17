import type {
  AnswerOutput,
  Citation,
  Episode,
  RetrievedItem,
  SourceWithEpisode,
  Thread,
} from '@eara/core';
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
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const cited =
    output === null || output.abstained
      ? []
      : output.citations.flatMap(({ id, quote }) => {
          const item = itemsById.get(id);
          return item === undefined ? [] : [{ item, quote }];
        });
  const citations = verifyCitations(cited, retrieval);
  if (output === null || citations.length === 0) {
    return { answer: abstention(retrieval), abstained: true, citations: [] };
  }
  return { answer: output.answer, abstained: false, citations };
}

/** What a citation is checked against: the cited items' sources, episodes and threads. */
export interface CitationEvidence {
  sources: readonly SourceWithEpisode[];
  episodes: readonly Episode[];
  threads: ReadonlyMap<string, Thread>;
}

/**
 * The citations that check out, each once: a record's quote must be in the text
 * the model was shown or in one of its source quotes; an episode's must be in the
 * transcript itself. Each gets the place it was said.
 */
export function verifyCitations(
  cited: readonly { item: RetrievedItem; quote: string }[],
  evidence: CitationEvidence,
): Citation[] {
  const seen = new Set<string>();
  return cited.flatMap(({ item, quote }) => {
    const key = `${item.id}|${quote}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const citation =
      item.type === 'record'
        ? recordCitation(quote, item, evidence)
        : episodeCitation(item.id, quote, evidence);
    return citation === null ? [] : [citation];
  });
}

function recordCitation(
  quote: string,
  item: RetrievedItem,
  evidence: CitationEvidence,
): Citation | null {
  const sources = evidence.sources.filter((source) => source.recordId === item.id);
  const quoted = item.text.includes(quote) || sources.some((s) => s.quote?.includes(quote));
  const source = citedSource(sources, quote);
  if (!quoted || source === undefined) return null;
  return {
    type: 'record',
    id: item.id,
    quote,
    source: describeSource(source.episode, evidence.threads, source.charStart),
  };
}

function episodeCitation(id: string, quote: string, evidence: CitationEvidence): Citation | null {
  const episode = evidence.episodes.find((e) => e.id === id);
  if (episode === undefined) return null;
  const offset = quoteOffset(episode, quote);
  // The item text adds a header to the content; a quote must come from the content.
  if (offset === null) return null;
  return {
    type: 'episode',
    id,
    quote,
    source: describeSource(episode, evidence.threads, offset),
  };
}

/** "Not decided" only when a relevant open question on it was retrieved. */
function abstention(retrieval: Retrieval): string {
  const openQuestion = retrieval.ranked.some(
    (record) => record.kind === 'question' && retrieval.relevantIds.has(record.id),
  );
  return openQuestion ? NOT_DECIDED : NOTHING_YET;
}
