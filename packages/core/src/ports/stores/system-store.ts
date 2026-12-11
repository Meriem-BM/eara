import type { IdentityKind, Person } from '../../domain/conversation/people.ts';
import type { ChannelKind, Episode, Thread } from '../../domain/conversation/threads.ts';
import type { Entity } from '../../domain/memory/entities.ts';
import type { MemoryRecord } from '../../domain/memory/records.ts';
import type {
  CandidateQuery,
  EntityMatch,
  NewContact,
  NewDoneVersion,
  NewEdge,
  NewEntity,
  NewEpisode,
  NewRecord,
  NewRecordSource,
  NewThread,
  PersonMatch,
  RecordWithSources,
} from './system-commands.ts';

/**
 * System scope: sees every record in ONE workspace, regardless of
 * audience. Kept out of the core index on purpose: dependency-cruiser only lets
 * memory's ingestion and consolidation (and the storage adapter) import this file, so no
 * read path can reach it. Results must never be returned to a user directly.
 *
 * One method per real need of the write path: ingesting and deleting a thread.
 */
export interface SystemTx {
  readonly workspaceId: string;

  /** Serialises writers in this workspace until the transaction ends, so two ingests can't fork a chain. */
  lockWorkspaceForWrite(): Promise<void>;

  // ---- People (§5.2.1) ----------------------------------------------------
  /** Exact match on normalised identity values (e.g. lowercased emails). */
  findPeopleByIdentity(kind: IdentityKind, values: readonly string[]): Promise<PersonMatch[]>;
  /** Case-insensitive exact match on display names. */
  findPeopleByDisplayName(names: readonly string[]): Promise<PersonMatch[]>;
  createContact(contact: NewContact): Promise<Person>;

  // ---- Audiences (§5.2.2, §5.2.9) -----------------------------------------
  /** Returns the existing set with this hash, or creates it with `newId`. */
  findOrCreateAudienceSet(
    newId: string,
    memberIds: readonly string[],
    memberHash: string,
  ): Promise<string>;
  listAudienceMembers(audienceSetId: string): Promise<string[]>;

  // ---- Threads and episodes (§5.2.3–4, §5.4) ------------------------------
  findThreadByExternalId(channel: ChannelKind, externalId: string): Promise<Thread | null>;
  findThread(threadId: string): Promise<Thread | null>;
  insertThread(thread: NewThread): Promise<Thread>;
  insertEpisodes(episodes: readonly NewEpisode[]): Promise<Episode[]>;
  /** Returns how many episodes were soft-deleted. */
  softDeleteThreadEpisodes(threadId: string, at: Date): Promise<number>;

  // ---- Entities (§5.2.7) --------------------------------------------------
  /** Case-insensitive exact match on canonical names and aliases. */
  findEntitiesByName(names: readonly string[]): Promise<EntityMatch[]>;
  findMostSimilarEntity(embedding: Float32Array, minSimilarity: number): Promise<Entity | null>;
  createEntity(entity: NewEntity): Promise<Entity>;

  // ---- Records (§5.2.8–10) ------------------------------------------------
  /** Current records (not closed, not retracted), best match first. */
  findResolutionCandidates(query: CandidateQuery): Promise<MemoryRecord[]>;
  /** Includes retracted versions, which still reserve their numbers. Call under the write lock. */
  nextRecordVersion(chainId: string): Promise<number>;
  insertRecord(record: NewRecord): Promise<MemoryRecord>;
  addRecordSource(recordId: string, source: NewRecordSource): Promise<void>;
  addEdge(edge: NewEdge): Promise<void>;
  /** Ends a version's validity (supersedes). */
  closeRecord(recordId: string, validTo: Date): Promise<void>;
  /**
   * A commitment's next version, done: same content, attrs, entities and embedding
   * as `targetId`, sourced only from the fulfilling quote. Only commitments.
   */
  insertDoneVersion(version: NewDoneVersion): Promise<MemoryRecord>;
  setRecordAudience(recordId: string, audienceSetId: string): Promise<void>;

  // ---- Deleting (§5.4) ----------------------------------------------------
  /** Every record with at least one source in the thread, with ALL its sources. */
  listRecordsSourcedFromThread(threadId: string): Promise<RecordWithSources[]>;
  retractRecord(recordId: string, at: Date): Promise<void>;
  removeRecordSources(recordId: string, episodeIds: readonly string[]): Promise<void>;
  /** The newest non-retracted version below `version` in the chain. */
  findPreviousVersion(chainId: string, version: number): Promise<MemoryRecord | null>;
  /** Makes a closed version current again (valid_to = null). */
  reopenRecord(recordId: string): Promise<void>;
}

export interface SystemStore {
  withSystemScope<T>(workspaceId: string, fn: (tx: SystemTx) => Promise<T>): Promise<T>;
}
