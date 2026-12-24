import type {
  EdgeKind,
  Episode,
  MemoryRecord,
  Person,
  QueryPlan,
  RecordEdge,
  ScopedTx,
  SourceWithEpisode,
  TextQuery,
  Thread,
} from '@eara/core';
import { threadsOf } from '../../common/sources.ts';
import { fuseRankings, type RecordHits, rankRecords } from './rank.ts';
import type { SearchWindow } from './window.ts';

/** How many hits each search returns, before they are put together. */
const SEARCH_LIMIT = 30;

/** Which links are followed from the records found, and how far. */
const WALK_KINDS: readonly EdgeKind[] = ['supersedes', 'contradicts', 'refines', 'fulfills'];
const WALK_HOPS = 2;

/** How many earlier versions are shown when the question is about what changed. */
const HISTORY_VERSIONS = 3;

/** With fewer relevant records than this, the conversations themselves are searched too. */
const MIN_RELEVANT_RECORDS = 3;
const TOP_EPISODES = 8;

/** How a plan names the asker. */
const ASKER = 'me';

export interface RetrieveInput {
  plan: QueryPlan;
  window: SearchWindow;
  embedding: Float32Array;
  askerId: string;
  /** Leaves out other kinds and dates, instead of only ranking them lower. */
  strict: boolean;
}

/** What a search found. The asker can see all of it. */
export interface Retrieval {
  /** The best matches first. */
  ranked: MemoryRecord[];
  /** Linked to a match, or an earlier version of one. */
  related: MemoryRecord[];
  /** The matches that really fit the question. */
  relevantIds: ReadonlySet<string>;
  /** The links between the records above. */
  edges: RecordEdge[];
  episodes: Episode[];
  sources: SourceWithEpisode[];
  threads: ReadonlyMap<string, Thread>;
  people: ReadonlyMap<string, Person>;
}

type SearchLimits = Omit<TextQuery, 'text'>;

export async function retrieve(tx: ScopedTx, input: RetrieveInput): Promise<Retrieval> {
  const { plan, window, embedding, strict } = input;
  const limits: SearchLimits = {
    asOf: window.asOf,
    limit: SEARCH_LIMIT,
    ...(strict ? { only: { kinds: plan.kinds, from: window.from, to: window.to } } : {}),
  };

  const { top, relevantIds } = rankRecords(await searchRecords(tx, input, limits), plan, window);
  const loaded = new Map(top.map((record) => [record.id, record]));
  const links = await followLinks(tx, loaded, window);
  if (plan.wantsHistory) await addEarlierVersions(tx, loaded, window);

  const needsExcerpts = relevantIds.size < MIN_RELEVANT_RECORDS || plan.wantsWording;
  const episodes = needsExcerpts
    ? await searchEpisodes(tx, plan.searchText, embedding, limits)
    : [];

  const records = [...loaded.values()];
  const sources = await tx.listRecordSources(records.map((record) => record.id));
  const rankedIds = new Set(top.map((record) => record.id));

  return {
    ranked: top,
    related: records.filter((record) => !rankedIds.has(record.id)),
    relevantIds,
    edges: await settleContradictions(
      tx,
      links.filter((link) => loaded.has(link.fromId) && loaded.has(link.toId)),
      window,
    ),
    episodes,
    sources,
    threads: await threadsOf(tx, [...sources.map(({ episode }) => episode), ...episodes]),
    people: await peopleIn(tx, records),
  };
}

async function searchRecords(
  tx: ScopedTx,
  { plan, embedding, askerId }: RetrieveInput,
  limits: SearchLimits,
): Promise<RecordHits> {
  const isAsker = (name: string) => name.toLowerCase() === ASKER;
  return {
    vector: await tx.searchRecordsByVector({ ...limits, embedding }),
    text: await tx.searchRecordsByText({ ...limits, text: plan.searchText }),
    entity: await tx.findRecordsByEntityNames({ ...limits, names: plan.entities }),
    people: await tx.findRecordsByPeople({
      ...limits,
      names: plan.people.filter((name) => !isAsker(name)),
      personIds: plan.people.some(isAsker) ? [askerId] : [],
    }),
    conversation: await tx.findRecordsByThreadTitles({ ...limits, titles: plan.conversations }),
  };
}

async function searchEpisodes(
  tx: ScopedTx,
  text: string,
  embedding: Float32Array,
  limits: SearchLimits,
): Promise<Episode[]> {
  const near = await tx.searchEpisodesByVector({ ...limits, embedding });
  const byMeaning = near.map(({ episode }) => episode);
  const byText = await tx.searchEpisodesByText({ ...limits, text });
  return fuseRankings([byMeaning, byText]).slice(0, TOP_EPISODES);
}

/** Adds the records linked to those in `loaded`, a few steps away. Returns the links it saw. */
async function followLinks(
  tx: ScopedTx,
  loaded: Map<string, MemoryRecord>,
  { asOf }: SearchWindow,
): Promise<RecordEdge[]> {
  const links = new Map<string, RecordEdge>();
  let frontier = [...loaded.keys()];

  for (let hop = 0; hop < WALK_HOPS && frontier.length > 0; hop += 1) {
    const found = await tx.listEdges({ recordIds: frontier, kinds: WALK_KINDS, asOf });
    for (const link of found) links.set(`${link.fromId}|${link.toId}|${link.kind}`, link);

    const ends = new Set(found.flatMap(({ fromId, toId }) => [fromId, toId]));
    const added = await tx.getRecords(
      [...ends].filter((id) => !loaded.has(id)),
      asOf,
    );
    for (const record of added) loaded.set(record.id, record);
    frontier = added.map((record) => record.id);
  }
  return [...links.values()];
}

/** Adds the versions that came just before the newest one we have of each record. */
async function addEarlierVersions(
  tx: ScopedTx,
  loaded: Map<string, MemoryRecord>,
  { asOf }: SearchWindow,
): Promise<void> {
  const newest = new Map<string, number>();
  for (const { chainId, version } of loaded.values())
    newest.set(chainId, Math.max(newest.get(chainId) ?? 0, version));

  // They come oldest first.
  const versions = await tx.listChainVersions([...newest.keys()], asOf);
  for (const [chainId, last] of newest) {
    const earlier = versions.filter(
      (record) => record.chainId === chainId && record.version < last,
    );
    for (const record of earlier.slice(-HISTORY_VERSIONS)) loaded.set(record.id, record);
  }
}

/**
 * Marks a contradiction as resolved once one of its sides was replaced. This is worked out for
 * each asker and never saved. If the change was made in a meeting the asker wasn't in, a
 * resolved contradiction would tell them that something changed.
 */
async function settleContradictions(
  tx: ScopedTx,
  links: readonly RecordEdge[],
  { asOf }: SearchWindow,
): Promise<RecordEdge[]> {
  const isOpen = (link: RecordEdge) => link.kind === 'contradicts' && !link.resolved;
  const ends = new Set(links.filter(isOpen).flatMap(({ fromId, toId }) => [fromId, toId]));
  if (ends.size === 0) return [...links];

  const current = new Set(await tx.filterCurrent([...ends], asOf));
  const stands = ({ fromId, toId }: RecordEdge) => current.has(fromId) && current.has(toId);
  return links.map((link) => (isOpen(link) && !stands(link) ? { ...link, resolved: true } : link));
}

async function peopleIn(
  tx: ScopedTx,
  records: readonly MemoryRecord[],
): Promise<Map<string, Person>> {
  const ids = records
    .flatMap(({ assertedBy, heldBy }) => [assertedBy, heldBy])
    .filter((id) => id !== null);
  const people = await tx.listPeople([...new Set(ids)]);
  return new Map(people.map((person) => [person.id, person]));
}
