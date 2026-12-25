import type { RecordCounts } from '../../contracts/records.ts';
import type { Person, Scope } from '../../domain/conversation/people.ts';
import type { Episode, Thread } from '../../domain/conversation/threads.ts';
import type { RecordEdge } from '../../domain/memory/edges.ts';
import type { Entity } from '../../domain/memory/entities.ts';
import type { MemoryRecord, RecordWithEmbedding } from '../../domain/memory/records.ts';
import type {
  AsOf,
  EdgeQuery,
  EntityNameQuery,
  KnownPerson,
  MeetingParticipant,
  MeetingRecordsQuery,
  PeopleQuery,
  RecordListQuery,
  ScoredEpisode,
  ScoredRecord,
  SourceWithEpisode,
  TextQuery,
  ThreadTitleQuery,
  VectorQuery,
} from './scoped-queries.ts';

/**
 * A transaction whose reads are filtered by Postgres RLS to what `scope.personId`
 * may see. One method per real need. There is deliberately no generic query
 * escape hatch. Record searches return only records current for the asker (or at
 * `asOf`) (scoped-queries.ts says what that means).
 */
export interface ScopedTx {
  readonly scope: Scope;

  /** A person in the scope's workspace, or null. Used to check the asker belongs there. */
  findPerson(personId: string): Promise<Person | null>;

  /** People in the scope's workspace, for speaker names. A duplicate has the real one's name. */
  listPeople(personIds: readonly string[]): Promise<Person[]>;

  /** The asker, and the contacts merged into them. */
  listOwnIds(): Promise<string[]>;

  /** Everyone a name or an address can mean, duplicates too: by whole name, else by first name. */
  findPeopleCalled(nameOrEmail: string): Promise<KnownPerson[]>;
  describePeople(personIds: readonly string[]): Promise<KnownPerson[]>;

  /** The topics the asker has heard of by this name, in any case. */
  findEntitiesCalled(name: string): Promise<Entity[]>;

  /**
   * The thread if the asker is in its audience, else null. "Not visible" and
   * "doesn't exist" are deliberately the same answer, so nothing leaks.
   */
  findVisibleThread(threadId: string): Promise<Thread | null>;

  listVisibleThreads(threadIds: readonly string[]): Promise<Thread[]>;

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

  /** Visible, non-retracted records by id. Any version, but none recorded after `asOf`. */
  getRecords(recordIds: readonly string[], asOf: AsOf): Promise<MemoryRecord[]>;

  /** Those of these records that are current for the asker (at `asOf`), in no order. */
  filterCurrent(recordIds: readonly string[], asOf: AsOf): Promise<string[]>;

  /** Visible edges of these kinds touching any of the records, at either end. */
  listEdges(query: EdgeQuery): Promise<RecordEdge[]>;

  /** Unsettled contradictions between two records current for the asker, newest first. */
  listOpenContradictions(limit: number): Promise<RecordEdge[]>;

  /** What current decisions replaced since then (from the new one to the old), newest first. */
  listReplacedDecisions(since: Date, limit: number): Promise<RecordEdge[]>;

  /** Every visible, non-retracted version of these chains (bounded by `asOf`), oldest first. */
  listChainVersions(chainIds: readonly string[], asOf: AsOf): Promise<MemoryRecord[]>;

  /** The visible sources of these records, oldest episode first. */
  listRecordSources(recordIds: readonly string[]): Promise<SourceWithEpisode[]>;

  /** For GET /records: current records (or all visible versions), newest (valid_from) first. */
  listRecords(query: RecordListQuery): Promise<MemoryRecord[]>;

  /** Every current record the asker can see, counted. A promise is late when due before `today`. */
  countRecords(today: Date): Promise<RecordCounts>;

  /** Nearest visible, non-deleted episodes first. With `asOf`, none that happened after it. */
  searchEpisodesByVector(query: VectorQuery): Promise<ScoredEpisode[]>;

  searchEpisodesByText(query: TextQuery): Promise<Episode[]>;

  /** Visible, non-deleted episodes by id, in no order. */
  getEpisodes(episodeIds: readonly string[]): Promise<Episode[]>;

  /**
   * What the asker sees alone (contacts, who can't sign in, don't count): every version of
   * those records and every one of those episodes, oldest first.
   */
  listOnlyMine(): Promise<{ records: MemoryRecord[]; episodes: Episode[] }>;

  /** Episodes the asker spoke in that other members see too, oldest first. */
  listSharedEpisodesISpokeIn(): Promise<Episode[]>;

  /** Current records a meeting is likely to touch, newest (valid_from) first, with embeddings. */
  loadMeetingRecords(query: MeetingRecordsQuery): Promise<RecordWithEmbedding[]>;

  /**
   * The person each meeting participant is, in order: by email, else by a name only one person
   * has (their own, or one heard in a meeting). Null when we can't tell, as for a guest with
   * someone's name and an email we don't know.
   */
  matchParticipants(participants: readonly MeetingParticipant[]): Promise<(string | null)[]>;

  /** The person behind each email address, in order. Null for an address we don't know. */
  findPeopleByEmail(emails: readonly string[]): Promise<(string | null)[]>;
}

/** The asker-facing store. Every user-data read happens inside `withScope`. */
export interface ScopedStore {
  withScope<T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>): Promise<T>;
}
