import type { MemoryRecord, QueryPlan, ScoredRecord } from '@eara/core';
import { fuseRankings } from './rrf.ts';
import { inPeriod, type SearchWindow } from './window.ts';

/** Records kept after fusing the searches. */
export const TOP_RECORDS = 12;

/**
 * Cosine similarity at which a record counts as relevant without a word match.
 * A starting point for the evals to tune: unrelated text with the embedding models
 * we use tends to sit well below it.
 */
export const RELEVANCE_MIN_SIMILARITY = 0.3;

export interface RecordHits {
  vector: readonly ScoredRecord[];
  text: readonly MemoryRecord[];
  /** Records linked to an entity the planner named. */
  entity: readonly MemoryRecord[];
  /** Records said or held by a person the question is about. */
  people: readonly MemoryRecord[];
  /** Records from a conversation the question names. */
  conversation: readonly MemoryRecord[];
}

export interface RankedRecords {
  top: MemoryRecord[];
  /** Ids of top records that matched the words or came close in meaning. */
  relevantIds: Set<string>;
}

/**
 * Fuses the searches with RRF. The boosts are extra ranked lists: records linked to
 * a planned entity, by a person or from a conversation the question names, of a
 * planned kind, or from the planned period. A record found
 * by several lists rises; one found by a boost alone can still make the cut.
 */
export function rankRecords(
  hits: RecordHits,
  plan: QueryPlan,
  window: SearchWindow,
): RankedRecords {
  const byId = new Map<string, MemoryRecord>();
  const all = [
    ...hits.vector.map((hit) => hit.record),
    ...hits.text,
    ...hits.entity,
    ...hits.people,
    ...hits.conversation,
  ];
  for (const record of all) {
    if (!byId.has(record.id)) byId.set(record.id, record);
  }
  const candidates = [...byId.values()];
  const hasPeriod = window.from !== null || window.to !== null;

  const lists = [
    hits.vector.map((hit) => hit.record.id),
    hits.text.map((record) => record.id),
    hits.entity.map((record) => record.id),
    hits.people.map((record) => record.id),
    hits.conversation.map((record) => record.id),
    plan.kinds.length === 0
      ? []
      : candidates.filter((record) => plan.kinds.includes(record.kind)).map((r) => r.id),
    hasPeriod
      ? candidates.filter((record) => inPeriod(record.validFrom, window)).map((r) => r.id)
      : [],
  ];
  const top = fuseRankings(lists)
    .slice(0, TOP_RECORDS)
    .flatMap((id) => byId.get(id) ?? []);

  const textIds = new Set(hits.text.map((record) => record.id));
  const closeIds = new Set(
    hits.vector
      .filter((hit) => hit.similarity >= RELEVANCE_MIN_SIMILARITY)
      .map((hit) => hit.record.id),
  );
  const relevantIds = new Set(
    top.filter((r) => textIds.has(r.id) || closeIds.has(r.id)).map((r) => r.id),
  );
  return { top, relevantIds };
}
