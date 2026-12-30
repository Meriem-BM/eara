import type {
  Episode,
  MemoryCitation,
  Receipt,
  RetrievedItem,
  Scope,
  SourceWithEpisode,
  Thread,
} from '@eara/core';
import { citedSource, describeSource, quoteOffset, threadsOf } from '../common/sources.ts';
import type { ReadDeps } from '../deps.ts';

// Checks the quotes in an answer.

/** What the quotes are checked against. */
export interface CitationEvidence {
  sources: readonly SourceWithEpisode[];
  episodes: readonly Episode[];
  threads: ReadonlyMap<string, Thread>;
}

/**
 * Returns the quotes that are right, with where they were said. Everything is read again, so
 * something the asker can't see any more isn't cited.
 */
export async function cite(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
  cited: readonly { receipt: Receipt; quote: string }[],
): Promise<MemoryCitation[]> {
  if (cited.length === 0) return [];
  const idsOf = (type: Receipt['type']) => {
    const receipts = cited.map(({ receipt }) => receipt).filter((receipt) => receipt.type === type);
    return [...new Set(receipts.map(({ id }) => id))];
  };

  return deps.scopedStore.withScope(scope, async (tx) => {
    const records = await tx.getRecords(idsOf('record'), null);
    const visible = new Set(records.map(({ id }) => id));
    const sources = await tx.listRecordSources([...visible]);
    const episodes = await tx.getEpisodes(idsOf('episode'));
    const threads = await threadsOf(tx, [...sources.map(({ episode }) => episode), ...episodes]);

    return verifyCitations(
      cited
        .filter(({ receipt }) => receipt.type === 'episode' || visible.has(receipt.id))
        .map(({ receipt, quote }) => ({ item: receipt, quote })),
      { sources, episodes, threads },
    );
  });
}

/** Keeps the quotes that are really in what they cite, each one once. */
export function verifyCitations(
  cited: readonly { item: RetrievedItem; quote: string }[],
  evidence: CitationEvidence,
): MemoryCitation[] {
  const once = new Map(
    cited.map((citation) => [`${citation.item.id}|${citation.quote}`, citation]),
  );
  return [...once.values()].flatMap(
    ({ item, quote }) =>
      (item.type === 'record'
        ? recordCitation(item, quote, evidence)
        : episodeCitation(item.id, quote, evidence)) ?? [],
  );
}

/** The quote has to be in the text the model read, or in the words the record came from. */
function recordCitation(
  { id, text }: RetrievedItem,
  quote: string,
  evidence: CitationEvidence,
): MemoryCitation | null {
  const sources = evidence.sources.filter(({ recordId }) => recordId === id);
  const isThere = [text, ...sources.map((source) => source.quote)].some((words) =>
    words?.includes(quote),
  );
  if (!isThere) return null;

  // Without a source, the conversation was erased.
  const source = citedSource(sources, quote);
  const said = source?.quote;
  return {
    type: 'record',
    id,
    quote,
    ...(said && !said.includes(quote) ? { said } : {}),
    source: source ? describeSource(source.episode, evidence.threads, source.charStart) : null,
  };
}

/** The quote has to be in the conversation itself, not in the title we add above it. */
function episodeCitation(
  id: string,
  quote: string,
  { episodes, threads }: CitationEvidence,
): MemoryCitation | null {
  const episode = episodes.find((candidate) => candidate.id === id);
  const offset = episode && quoteOffset(episode, quote);
  if (episode === undefined || offset === undefined || offset === null) return null;
  return { type: 'episode', id, quote, source: describeSource(episode, threads, offset) };
}
