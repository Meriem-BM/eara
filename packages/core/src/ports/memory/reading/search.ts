import type { RecordCounts } from '../../../contracts/records.ts';
import type { Entity } from '../../../domain/memory/entities.ts';
import type { CommitmentState, MemoryRecord, RecordKind } from '../../../domain/memory/records.ts';

// Finding records by meaning, words, name, person or conversation.

/**
 * Which versions count. null: the asker's current view. A date: the latest version
 * the asker can see that was valid and recorded by then. Retracted records never
 * count: retraction means the source meeting was deleted.
 */
export type AsOf = Date | null;

/** Leaves out everything else. An empty or null part leaves nothing out. */
export interface SearchFilter {
  /** Excerpts have no kind, so this only filters records. */
  kinds: readonly RecordKind[];
  /** Said from this moment on. */
  from: Date | null;
  /** Said up to this moment. */
  to: Date | null;
}

interface SearchQuery {
  asOf: AsOf;
  limit: number;
  only?: SearchFilter;
}

export interface VectorQuery extends SearchQuery {
  embedding: Float32Array;
}

export interface TextQuery extends SearchQuery {
  /** Search words. Any of them may match. */
  text: string;
}

export interface EntityNameQuery extends SearchQuery {
  /** Canonical names or aliases, matched case-insensitively. */
  names: readonly string[];
}

export interface PeopleQuery extends SearchQuery {
  /** Names as people say them: a full name, or a first name matching the start of one. */
  names: readonly string[];
  personIds: readonly string[];
}

export interface ThreadTitleQuery extends SearchQuery {
  /** Words or phrases a thread title contains ("kickoff", "sales sync"), any case. */
  titles: readonly string[];
}

/** People named in a question, or known by id: a name matches a display name or its first part. */
export interface PeopleRef {
  names: readonly string[];
  personIds: readonly string[];
}

export interface RecordListQuery {
  kind: RecordKind | null;
  entityName: string | null;
  /** Also earlier visible versions, not only the current ones. */
  includeHistory: boolean;
  /** Held by one of these people (a commitment's owner). */
  heldBy?: PeopleRef;
  /** Due on or before this day. Records without a due date are left out. */
  dueBy?: Date;
  commitmentState?: CommitmentState;
  /** Said in this conversation. */
  threadId?: string;
  /** As things stood then, or now when left out. */
  asOf?: Date;
  limit: number;
}

export interface ScoredRecord {
  record: MemoryRecord;
  /** Cosine similarity to the query embedding. */
  similarity: number;
}

export interface SearchReading {
  /** The topics the asker has heard of by this name, in any case. */
  findEntitiesCalled(name: string): Promise<Entity[]>;

  /** Nearest records first. */
  searchRecordsByVector(query: VectorQuery): Promise<ScoredRecord[]>;

  /** Full-text matches, best first. */
  searchRecordsByText(query: TextQuery): Promise<MemoryRecord[]>;

  /** Records linked to an entity with one of these names, newest (valid_from) first. */
  findRecordsByEntityNames(query: EntityNameQuery): Promise<MemoryRecord[]>;

  /** Records said or held by these people, newest (valid_from) first. */
  findRecordsByPeople(query: PeopleQuery): Promise<MemoryRecord[]>;

  /** Records from threads whose title contains one of these, newest (valid_from) first. */
  findRecordsByThreadTitles(query: ThreadTitleQuery): Promise<MemoryRecord[]>;

  /** For GET /records: current records (or all visible versions), newest (valid_from) first. */
  listRecords(query: RecordListQuery): Promise<MemoryRecord[]>;

  /** Every current record the asker can see, counted. A promise is late when due before `today`. */
  countRecords(today: Date): Promise<RecordCounts>;
}
