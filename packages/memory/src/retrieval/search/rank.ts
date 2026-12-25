import type { MemoryRecord, QueryPlan, ScoredRecord } from '@eara/core';
import { hasPeriod, inPeriod, type SearchWindow } from './window.ts';

/** How many records are kept. */
export const TOP_RECORDS = 12;

/**
 * From this similarity on, a record fits the question even without the same words. It is a first
 * guess, to be tuned with the evals.
 */
export const RELEVANCE_MIN_SIMILARITY = 0.3;

/** The usual value for this formula. A higher one makes the first places count less. */
const RRF_K = 60;

/** What each search found, best first. */
export interface RecordHits {
  vector: readonly ScoredRecord[];
  text: readonly MemoryRecord[];
  /** About something the question names. */
  entity: readonly MemoryRecord[];
  /** Said or held by someone the question names. */
  people: readonly MemoryRecord[];
  /** From a conversation the question names. */
  conversation: readonly MemoryRecord[];
}

export interface RankedRecords {
  top: MemoryRecord[];
  /** The ones that have the words, or are close in meaning. */
  relevantIds: Set<string>;
}

/**
 * Puts the searches together. A record found by several of them moves up, and so does one of a
 * kind or from a period the question is about.
 */
export function rankRecords(
  { vector, text, entity, people, conversation }: RecordHits,
  plan: QueryPlan,
  window: SearchWindow,
): RankedRecords {
  const searches = [vector.map(({ record }) => record), text, entity, people, conversation];
  const found = uniqueById(searches.flat());

  const top = fuseRankings([
    ...searches,
    found.filter((record) => plan.kinds.includes(record.kind)),
    hasPeriod(window) ? found.filter((record) => inPeriod(record.validFrom, window)) : [],
  ]).slice(0, TOP_RECORDS);

  const close = vector.filter(({ similarity }) => similarity >= RELEVANCE_MIN_SIMILARITY);
  const fits = new Set([...text, ...close.map(({ record }) => record)].map(({ id }) => id));
  return { top, relevantIds: new Set(top.map(({ id }) => id).filter((id) => fits.has(id))) };
}

/**
 * Reciprocal rank fusion: each list gives an item 1 / (k + its place), and the sums decide the
 * order. Being high in several lists beats being first in one. On a tie, the item seen first wins.
 */
export function fuseRankings<T extends { id: string }>(lists: readonly (readonly T[])[]): T[] {
  const scores = new Map<string, number>();
  for (const list of lists) {
    for (const [index, { id }] of list.entries())
      scores.set(id, (scores.get(id) ?? 0) + 1 / (RRF_K + index + 1));
  }
  const score = ({ id }: T) => scores.get(id) ?? 0;
  return uniqueById(lists.flat()).sort((a, b) => score(b) - score(a));
}

function uniqueById<T extends { id: string }>(items: readonly T[]): T[] {
  const byId = new Map<string, T>();
  for (const item of items) if (!byId.has(item.id)) byId.set(item.id, item);
  return [...byId.values()];
}
