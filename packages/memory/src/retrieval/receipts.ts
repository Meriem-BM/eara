import type { Citation, QueryPlan, Receipt, Scope } from '@eara/core';
import type { ReadDeps } from '../deps.ts';
import { verifyCitations } from './answer/citations.ts';
import { searchWithPlan } from './ask.ts';

/** Ask's retrieval with a plan the caller wrote, as receipts: what the agent may cite. */
export async function searchReceipts(
  deps: ReadDeps,
  scope: Scope,
  plan: QueryPlan,
  asOf?: Date,
): Promise<Receipt[]> {
  const { retrieval, items } = await searchWithPlan(deps, scope, plan, asOf, deps.clock.now());
  const kinds = new Map(
    [...retrieval.ranked, ...retrieval.related].map((record) => [record.id, record.kind]),
  );
  return items.map((item) => ({ ...item, recordKind: kinds.get(item.id) ?? null }));
}

/**
 * The cited quotes that check out, read again in the asker's scope at answer time:
 * a record or excerpt they can no longer see gives no citation, and neither does a
 * quote that isn't in what they were shown.
 */
export function cite(
  deps: Pick<ReadDeps, 'scopedStore'>,
  scope: Scope,
  cited: readonly { receipt: Receipt; quote: string }[],
): Promise<Citation[]> {
  if (cited.length === 0) return Promise.resolve([]);
  const idsOf = (type: Receipt['type']) => [
    ...new Set(
      cited.filter(({ receipt }) => receipt.type === type).map(({ receipt }) => receipt.id),
    ),
  ];
  return deps.scopedStore.withScope(scope, async (tx) => {
    const visible = new Set(
      (await tx.getRecords(idsOf('record'), null)).map((record) => record.id),
    );
    const sources = await tx.listRecordSources([...visible]);
    const episodes = await tx.getEpisodes(idsOf('episode'));
    const threadIds = [
      ...new Set([
        ...sources.map((source) => source.episode.threadId),
        ...episodes.map((episode) => episode.threadId),
      ]),
    ];
    const threads = new Map((await tx.listVisibleThreads(threadIds)).map((t) => [t.id, t]));
    const usable = cited.filter(
      ({ receipt }) => receipt.type === 'episode' || visible.has(receipt.id),
    );
    return verifyCitations(
      usable.map(({ receipt, quote }) => ({ item: receipt, quote })),
      { sources, episodes, threads },
    );
  });
}
