import type {
  EdgeKind,
  Episode,
  MemoryRecord,
  Person,
  QueryPlan,
  RecordEdge,
  ScopedTx,
  SourceWithEpisode,
  Thread,
} from '@eara/core';
import { contradictionEnds, settleContradictions } from './contradictions.ts';
import { rankRecords } from './rank.ts';
import { fuseRankings } from './rrf.ts';
import type { SearchWindow } from './window.ts';

/** How many hits each search returns before fusing. */
const SEARCH_LIMIT = 30;
/** The links followed out from the top records, and how far. */
const WALK_KINDS: readonly EdgeKind[] = ['supersedes', 'contradicts', 'refines', 'fulfills'];
const WALK_HOPS = 2;
const HISTORY_VERSIONS = 3;
/** How the planner refers to the asker ("I", "my", "our"). */
const ASKER = 'me';
/** Below this many relevant records, also search the transcripts. */
const MIN_RELEVANT_RECORDS = 3;
const TOP_EPISODES = 8;

/** Everything the answer is built from. All of it passed RLS for the asker. */
export interface Retrieval {
  /** Fused search results, best first. */
  ranked: MemoryRecord[];
  /** Reached from `ranked` along edges or chains. */
  related: MemoryRecord[];
  relevantIds: ReadonlySet<string>;
  /** Edges whose two ends are both in `ranked` or `related`; contradictions settled for the asker. */
  edges: RecordEdge[];
  episodes: Episode[];
  sources: SourceWithEpisode[];
  threads: ReadonlyMap<string, Thread>;
  people: ReadonlyMap<string, Person>;
}

export async function retrieve(
  tx: ScopedTx,
  plan: QueryPlan,
  window: SearchWindow,
  embedding: Float32Array,
  askerId: string,
): Promise<Retrieval> {
  const { asOf } = window;
  const query = { asOf, limit: SEARCH_LIMIT };
  const hits = {
    vector: await tx.searchRecordsByVector({ ...query, embedding }),
    text: await tx.searchRecordsByText({ ...query, text: plan.searchText }),
    entity: await tx.findRecordsByEntityNames({ ...query, names: plan.entities }),
    people: await tx.findRecordsByPeople({
      ...query,
      names: plan.people.filter((name) => name.toLowerCase() !== ASKER),
      personIds: plan.people.some((name) => name.toLowerCase() === ASKER) ? [askerId] : [],
    }),
    conversation: await tx.findRecordsByThreadTitles({ ...query, titles: plan.conversations }),
  };
  const { top, relevantIds } = rankRecords(hits, plan, window);

  const loaded = new Map(top.map((record) => [record.id, record]));
  const edges = await walkEdges(tx, loaded, window);
  if (plan.wantsHistory) await addEarlierVersions(tx, loaded, window);

  const episodes =
    relevantIds.size < MIN_RELEVANT_RECORDS || plan.wantsWording
      ? await searchEpisodes(tx, plan, window, embedding)
      : [];

  const records = [...loaded.values()];
  const sources = await tx.listRecordSources(records.map((record) => record.id));
  const threadIds = [
    ...new Set([
      ...sources.map((source) => source.episode.threadId),
      ...episodes.map((episode) => episode.threadId),
    ]),
  ];
  const personIds = [
    ...new Set(
      records.flatMap((record) => [record.assertedBy, record.heldBy]).filter((id) => id !== null),
    ),
  ];
  const rankedIds = new Set(top.map((record) => record.id));
  const shownEdges = edges.filter((edge) => loaded.has(edge.fromId) && loaded.has(edge.toId));
  const ends = [...new Set(contradictionEnds(shownEdges))];
  const currentIds = new Set(ends.length === 0 ? [] : await tx.filterCurrent(ends, asOf));

  return {
    ranked: top,
    related: records.filter((record) => !rankedIds.has(record.id)),
    relevantIds,
    edges: settleContradictions(shownEdges, currentIds),
    episodes,
    sources,
    threads: new Map((await tx.listVisibleThreads(threadIds)).map((t) => [t.id, t])),
    people: new Map((await tx.listPeople(personIds)).map((p) => [p.id, p])),
  };
}

/** Loads neighbours up to WALK_HOPS away into `loaded`; returns every edge seen. */
async function walkEdges(
  tx: ScopedTx,
  loaded: Map<string, MemoryRecord>,
  window: SearchWindow,
): Promise<RecordEdge[]> {
  const edges = new Map<string, RecordEdge>();
  let frontier = [...loaded.keys()];
  for (let hop = 0; hop < WALK_HOPS && frontier.length > 0; hop += 1) {
    const found = await tx.listEdges({ recordIds: frontier, kinds: WALK_KINDS, asOf: window.asOf });
    for (const edge of found) edges.set(`${edge.fromId}|${edge.toId}|${edge.kind}`, edge);
    const unseen = [...new Set(found.flatMap((edge) => [edge.fromId, edge.toId]))].filter(
      (id) => !loaded.has(id),
    );
    const neighbours = await tx.getRecords(unseen, window.asOf);
    for (const record of neighbours) loaded.set(record.id, record);
    frontier = neighbours.map((record) => record.id);
  }
  return [...edges.values()];
}

/** For each chain, the HISTORY_VERSIONS visible versions before the newest one loaded. */
async function addEarlierVersions(
  tx: ScopedTx,
  loaded: Map<string, MemoryRecord>,
  window: SearchWindow,
): Promise<void> {
  const newestLoaded = new Map<string, number>();
  for (const record of loaded.values()) {
    newestLoaded.set(
      record.chainId,
      Math.max(newestLoaded.get(record.chainId) ?? 0, record.version),
    );
  }
  const versions = await tx.listChainVersions([...newestLoaded.keys()], window.asOf);
  for (const [chainId, newest] of newestLoaded) {
    const earlier = versions
      .filter((record) => record.chainId === chainId && record.version < newest)
      .sort((a, b) => a.version - b.version)
      .slice(-HISTORY_VERSIONS);
    for (const record of earlier) loaded.set(record.id, record);
  }
}

async function searchEpisodes(
  tx: ScopedTx,
  plan: QueryPlan,
  window: SearchWindow,
  embedding: Float32Array,
): Promise<Episode[]> {
  const query = { asOf: window.asOf, limit: SEARCH_LIMIT };
  const byVector = await tx.searchEpisodesByVector({ ...query, embedding });
  const byText = await tx.searchEpisodesByText({ ...query, text: plan.searchText });
  const byId = new Map<string, Episode>();
  for (const episode of [...byVector.map((hit) => hit.episode), ...byText]) {
    byId.set(episode.id, episode);
  }
  return fuseRankings([byVector.map((hit) => hit.episode.id), byText.map((episode) => episode.id)])
    .slice(0, TOP_EPISODES)
    .flatMap((id) => byId.get(id) ?? []);
}
