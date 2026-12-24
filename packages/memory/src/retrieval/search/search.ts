import type { CitationSource, Findings, QueryPlan, Receipt, Scope } from '@eara/core';
import { assertMember } from '../../common/members.ts';
import { describeSource } from '../../common/sources.ts';
import type { ReadDeps } from '../../deps.ts';
import { buildItems } from './items.ts';
import { type Retrieval, retrieve } from './retrieve.ts';
import { searchWindow } from './window.ts';

// Searches memory for a question. Every read is limited to what the asker can see.

/** For live voice, which answers from these items itself. A second model call would be a silence. */
export async function find(deps: ReadDeps, scope: Scope, plan: QueryPlan): Promise<Findings> {
  await assertMember(deps, scope);
  const { retrieval, items } = await search(deps, scope, plan, { strict: false });
  return { items, source: bestSource(retrieval) };
}

/** For the agent: what it found, as items it can cite. */
export async function searchReceipts(
  deps: ReadDeps,
  scope: Scope,
  plan: QueryPlan,
  asOf?: Date,
): Promise<Receipt[]> {
  const { retrieval, items } = await search(deps, scope, plan, { asOf, strict: true });
  const records = [...retrieval.ranked, ...retrieval.related];
  const kinds = new Map(records.map(({ id, kind }) => [id, kind]));
  return items.map((item) => ({ ...item, recordKind: kinds.get(item.id) ?? null }));
}

async function search(
  deps: ReadDeps,
  scope: Scope,
  plan: QueryPlan,
  { asOf, strict }: { asOf?: Date | undefined; strict: boolean },
) {
  const window = searchWindow(plan, asOf, deps.clock.now());
  // Embedded first, so no transaction waits for a model.
  const [embedding] = await deps.embedder.embed([plan.searchText]);
  if (embedding === undefined) throw new Error('embedder returned no vector');

  const retrieval = await deps.scopedStore.withScope(scope, (tx) =>
    retrieve(tx, { plan, window, embedding, askerId: scope.personId, strict }),
  );
  return { retrieval, items: buildItems(retrieval) };
}

/** Where the best match was said: a record that fits the question, else an excerpt. */
function bestSource({
  ranked,
  relevantIds,
  sources,
  episodes,
  threads,
}: Retrieval): CitationSource | null {
  const relevant = ranked.find((record) => relevantIds.has(record.id));
  const [excerpt] = episodes;
  if (relevant === undefined && excerpt !== undefined)
    return describeSource(excerpt, threads, null);

  const best = relevant ?? ranked[0];
  const source = sources.find(({ recordId }) => recordId === best?.id);
  return source === undefined ? null : describeSource(source.episode, threads, source.charStart);
}
