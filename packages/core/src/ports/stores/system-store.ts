import type { IdentityKind, Person } from '../../domain/conversation/people.ts';
import type { ChannelKind, Episode, Thread } from '../../domain/conversation/threads.ts';
import type { Entity } from '../../domain/memory/entities.ts';
import type { MemoryRecord } from '../../domain/memory/records.ts';
import type {
  CandidateQuery,
  EntityMatch,
  InboundOutcome,
  InboundRow,
  NewConnection,
  NewContact,
  NewDoneVersion,
  NewEdge,
  NewEntity,
  NewEpisode,
  NewInboundRow,
  NewPersonIdentity,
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

  // ---- People -------------------------------------------------------------
  /** Exact match on normalised identity values (e.g. lowercased emails). */
  findPeopleByIdentity(kind: IdentityKind, values: readonly string[]): Promise<PersonMatch[]>;
  /** Case-insensitive exact match on display names. */
  findPeopleByDisplayName(names: readonly string[]): Promise<PersonMatch[]>;
  createContact(contact: NewContact): Promise<Person>;
  /**
   * Adds a handle to a person. A contact holding it hands it over; a member holding it
   * keeps it, and nothing changes.
   */
  addIdentity(identity: NewPersonIdentity): Promise<void>;
  /** The handles of one kind a person holds, e.g. their Telegram ids. */
  findHandles(personId: string, kind: IdentityKind): Promise<string[]>;

  // ---- Audiences ----------------------------------------------------------
  /** Returns the existing set with this hash, or creates it with `newId`. */
  findOrCreateAudienceSet(
    newId: string,
    memberIds: readonly string[],
    memberHash: string,
  ): Promise<string>;
  listAudienceMembers(audienceSetId: string): Promise<string[]>;
  /** Who could see what the thread held at that time. */
  listThreadViewersAt(threadId: string, at: Date): Promise<string[]>;
  /** Everyone in the workspace who can log in: who company knowledge is shared with. */
  listMemberIds(): Promise<string[]>;

  // ---- Threads and episodes -----------------------------------------------
  findThreadByExternalId(channel: ChannelKind, externalId: string): Promise<Thread | null>;
  findThread(threadId: string): Promise<Thread | null>;
  insertThread(thread: NewThread): Promise<Thread>;
  insertEpisodes(episodes: readonly NewEpisode[]): Promise<Episode[]>;
  /** The thread's newest episode that isn't deleted, for the context of what comes next. */
  findLastEpisode(threadId: string): Promise<Episode | null>;
  setThreadAudience(threadId: string, audienceSetId: string): Promise<void>;
  /** Threads holding company knowledge: shared with every member, those who join later too. */
  listCompanyThreads(): Promise<Thread[]>;
  /** The thread's episodes that aren't deleted, with who can see each. */
  listThreadEpisodes(threadId: string): Promise<{ id: string; audienceSetId: string }[]>;
  setEpisodeAudience(episodeId: string, audienceSetId: string): Promise<void>;
  /** Returns how many episodes were soft-deleted. */
  softDeleteThreadEpisodes(threadId: string, at: Date): Promise<number>;

  // ---- Channels -----------------------------------------------------------
  /**
   * Retires every active connection for (channel, externalRef), in any workspace,
   * then adds this one: a chat or an address belongs to one workspace at a time.
   */
  replaceConnection(connection: NewConnection): Promise<string>;
  bufferMessage(row: NewInboundRow): Promise<'buffered' | 'duplicate'>;
  /**
   * Pending rows of one thread, fewest tries first. No other worker takes them until
   * this transaction ends.
   */
  claimInbound(
    connectionId: string,
    threadExternalId: string,
    limit: number,
  ): Promise<InboundRow[]>;
  /** Marks the ones still pending. Returns how many. */
  markInbound(ids: readonly string[], outcome: InboundOutcome, at: Date): Promise<number>;
  /** Removes processed rows older than `before`. Returns how many. */
  deleteProcessedBefore(before: Date): Promise<number>;

  // ---- Entities -----------------------------------------------------------
  /** Case-insensitive exact match on canonical names and aliases. */
  findEntitiesByName(names: readonly string[]): Promise<EntityMatch[]>;
  findMostSimilarEntity(embedding: Float32Array, minSimilarity: number): Promise<Entity | null>;
  createEntity(entity: NewEntity): Promise<Entity>;

  // ---- Records ------------------------------------------------------------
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

  // ---- Deleting -----------------------------------------------------------
  /** Every record with at least one source in the thread, with ALL its sources. */
  listRecordsSourcedFromThread(threadId: string): Promise<RecordWithSources[]>;
  retractRecord(recordId: string, at: Date): Promise<void>;
  removeRecordSources(recordId: string, episodeIds: readonly string[]): Promise<void>;
  /** The newest non-retracted version below `version` in the chain. */
  findPreviousVersion(chainId: string, version: number): Promise<MemoryRecord | null>;
  /** Makes a closed version current again (valid_to = null). */
  reopenRecord(recordId: string): Promise<void>;
  /**
   * Ends every agent run in this workspace that still holds saved state, and clears it,
   * so nothing deleted comes back through a resumed run. How many.
   */
  expireAgentRuns(): Promise<number>;
}

export interface SystemStore {
  withSystemScope<T>(workspaceId: string, fn: (tx: SystemTx) => Promise<T>): Promise<T>;
}
