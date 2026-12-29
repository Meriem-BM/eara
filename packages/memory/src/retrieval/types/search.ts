import type {
  AsOf,
  Episode,
  MemoryRecord,
  Person,
  QueryPlan,
  RecordEdge,
  ScoredRecord,
  SourceWithEpisode,
  Thread,
} from '@eara/core';

/** When a question is about: how things stood on a day, and the period it asks for. */
export interface SearchWindow {
  asOf: AsOf;
  from: Date | null;
  to: Date | null;
}

/** What each search found, best first. */
export interface RecordHits {
  vector: readonly ScoredRecord[];
  text: readonly MemoryRecord[];
  /** About something the question names. */
  entity: readonly MemoryRecord[];
  /** Said or held by someone the question names. */
  people: readonly MemoryRecord[];
}

export interface RankedRecords {
  top: MemoryRecord[];
  /** The ones that have the words, or are close in meaning. */
  relevantIds: Set<string>;
}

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
