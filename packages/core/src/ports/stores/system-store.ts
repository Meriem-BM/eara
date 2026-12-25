import type { IdentityKind, Person } from '../../domain/conversation/people.ts';
import type { ChannelKind, Episode, Thread } from '../../domain/conversation/threads.ts';
import type { Entity } from '../../domain/memory/entities.ts';
import type { MemoryRecord } from '../../domain/memory/records.ts';
import type {
  BufferedMessage,
  CandidateQuery,
  EntityMatch,
  EpisodeRewrite,
  ForgottenInRuns,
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
  RecordsBy,
  RecordWithSources,
} from './system-commands.ts';

/**
 * System scope: sees every record in ONE workspace, regardless of
 * audience. Kept out of the core index on purpose: dependency-cruiser only lets
 * memory's ingestion and consolidation (and the storage adapter) import this file, so no
 * read path can reach it. Results must never be returned to a user directly.
 *
 * One method per real need of the write path: ingesting, correcting and forgetting.
 */
export interface SystemTx {
  readonly workspaceId: string;

  /**
   * Serialises writers in this workspace until the transaction ends, so two ingests can't
   * fork a chain.
   */
  lockWorkspaceForWrite(): Promise<void>;

  // ---- People -------------------------------------------------------------
  /**
   * Exact match on normalised identity values (e.g. lowercased emails). A duplicate's gives
   * the real person.
   */
  findPeopleByIdentity(kind: IdentityKind, values: readonly string[]): Promise<PersonMatch[]>;
  /** Case-insensitive exact match on display names. A duplicate's gives the real person. */
  findPeopleByDisplayName(names: readonly string[]): Promise<PersonMatch[]>;
  createContact(contact: NewContact): Promise<Person>;
  /**
   * Adds a handle to a person. A contact holding it hands it over. A member holding it
   * keeps it, and nothing changes.
   */
  addIdentity(identity: NewPersonIdentity): Promise<void>;
  /** The handles of one kind a person holds, e.g. their Telegram ids. */
  findHandles(personId: string, kind: IdentityKind): Promise<string[]>;
  /** This person, and the contacts merged into them. */
  listIdsOf(personId: string): Promise<string[]>;

  // ---- Audiences ----------------------------------------------------------
  /** Returns the existing set with this hash, or creates it with `newId`. */
  findOrCreateAudienceSet(
    newId: string,
    memberIds: readonly string[],
    memberHash: string,
  ): Promise<string>;
  /** Who can see it, each as the person they really are. */
  listAudienceMembers(audienceSetId: string): Promise<string[]>;
  /** Who could see what the thread held at that time. */
  listThreadViewersAt(threadId: string, at: Date): Promise<string[]>;
  /** Everyone in the workspace who can log in: who company knowledge is shared with. */
  listMemberIds(): Promise<string[]>;
  /**
   * The audiences this person is in with nobody else who can sign in, or could until
   * they were removed and may still come back. Contacts don't count.
   */
  listAudiencesOnlySeenBy(personId: string): Promise<string[]>;
  /** Removed and sent their own data before then, and not back since. Call under the write lock. */
  wasRemovedBefore(personId: string, before: Date): Promise<boolean>;
  /** What only they could see is gone: from now on they are a contact like any other. */
  finishRemoval(personId: string): Promise<void>;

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
  /**
   * The thread's episodes with who can see each, the erased ones too: a record outlives
   * its source.
   */
  listThreadEpisodes(threadId: string): Promise<{ id: string; audienceSetId: string }[]>;
  setEpisodeAudience(episodeId: string, audienceSetId: string): Promise<void>;
  /** Threads exactly these audiences see. */
  listThreadIdsSeenBy(audienceSetIds: readonly string[]): Promise<string[]>;

  // ---- Channels -----------------------------------------------------------
  /**
   * Retires every active connection for (channel, externalRef), in any workspace,
   * then adds this one: a chat or an address belongs to one workspace at a time.
   */
  replaceConnection(connection: NewConnection): Promise<string>;
  bufferMessage(row: NewInboundRow): Promise<'buffered' | 'duplicate'>;
  /**
   * Pending rows of one thread that nobody has reserved at `now`, fewest tries first. No
   * other worker takes them until this transaction ends.
   */
  claimInbound(
    connectionId: string,
    threadExternalId: string,
    now: Date,
    limit: number,
  ): Promise<InboundRow[]>;
  /** Keeps claimed rows from other workers until then, past this transaction. */
  reserveInbound(ids: readonly string[], until: Date): Promise<void>;
  /** Marks the ones still pending, and ends their reservation. Returns how many. */
  markInbound(ids: readonly string[], outcome: InboundOutcome, at: Date): Promise<number>;
  /** How many messages became memory since midnight UTC. */
  countProcessedToday(now: Date): Promise<number>;
  /** The buffered messages of one thread, waiting or already read. */
  listBuffered(channel: ChannelKind, threadExternalId: string): Promise<BufferedMessage[]>;
  /** Messages still waiting in the chats and addresses this member linked. */
  listWaiting(ownerId: string): Promise<BufferedMessage[]>;
  /** That message, if it is still waiting in a chat or address this member linked. */
  findWaiting(
    ownerId: string,
    channel: ChannelKind,
    messageExternalId: string,
  ): Promise<BufferedMessage | null>;
  setBufferedText(id: string, text: string): Promise<void>;
  /** Never to be read: their words go, and a worker already reading one can't save it. */
  dropBuffered(ids: readonly string[], at: Date): Promise<void>;
  /** Everything in the buffer from the chats and addresses this person linked. */
  deleteBufferedFrom(ownerId: string): Promise<void>;
  /** Removes processed rows older than `before`. Returns how many. */
  deleteProcessedBefore(before: Date): Promise<number>;

  // ---- Entities -----------------------------------------------------------
  /** Case-insensitive exact match on canonical names and aliases. */
  findEntitiesByName(names: readonly string[]): Promise<EntityMatch[]>;
  findMostSimilarEntity(embedding: Float32Array, minSimilarity: number): Promise<Entity | null>;
  createEntity(entity: NewEntity): Promise<Entity>;

  // ---- Duplicates ---------------------------------------------------------
  /**
   * Links a contact, and the duplicates it already had, to who they really are. False when
   * that isn't possible any more: one is gone, being erased, or the duplicate can sign in.
   */
  mergePeople(duplicateId: string, realId: string): Promise<boolean>;
  /** False when they weren't merged. */
  splitPeople(duplicateId: string): Promise<boolean>;
  mergeEntities(duplicateId: string, realId: string): Promise<boolean>;
  splitEntities(duplicateId: string): Promise<boolean>;

  // ---- Records ------------------------------------------------------------
  /**
   * Current records (not closed, not retracted), best match first. Merged entities count as
   * one.
   */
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
  /** Every version of the chain that isn't retracted, oldest first. */
  listLiveVersions(chainId: string): Promise<MemoryRecord[]>;
  listRecordEntities(recordId: string): Promise<Entity[]>;

  // ---- Forgetting ---------------------------------------------------------
  /** These records, each with ALL its sources. */
  listRecordsWithSources(by: RecordsBy): Promise<RecordWithSources[]>;
  /**
   * Takes a record out of memory for good: its words, sources and entity links go, and
   * entities nothing else mentions with them. Duplicates of such an entity stay together.
   * The row stays, so its version number does.
   */
  retractRecord(recordId: string, at: Date): Promise<void>;
  /** Episodes that aren't deleted, by id. */
  findEpisodes(episodeIds: readonly string[]): Promise<Episode[]>;
  /** Episodes that hold these words and that this person alone can see. */
  findEpisodesOnlySeenBy(personId: string, words: string): Promise<Episode[]>;
  rewriteEpisode(rewrite: EpisodeRewrite): Promise<void>;
  /**
   * Deletes the episodes of a thread or of these audiences, or these ones, and their
   * words. Which ones.
   */
  eraseEpisodes(
    which:
      | { threadId: string }
      | { audienceSetIds: readonly string[] }
      | { episodeIds: readonly string[] },
    at: Date,
  ): Promise<string[]>;
  /**
   * Erases the oldest episodes that came in before then, `limit` at most, and the quotes
   * taken from them. The records stay, still tied to a source that is gone. Returns how
   * many, and the threads with nothing left.
   */
  expireEpisodes(
    before: Date,
    at: Date,
    limit: number,
  ): Promise<{ episodes: number; emptied: string[] }>;
  eraseThreadTitle(threadId: string): Promise<void>;
  /** The record still has the source, but no longer the words it quoted. */
  clearSourceQuote(recordId: string, episodeId: string): Promise<void>;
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
  /** Takes the words out of the agent runs that read or repeated what is forgotten. */
  forgetInRuns(forgotten: ForgottenInRuns): Promise<void>;
  /**
   * Deletes questions and their answers: one person's, or `limit` of everyone's from
   * before then. How many.
   */
  deleteAgentRuns(which: { personId: string } | { before: Date; limit: number }): Promise<number>;
}

export interface SystemStore {
  withSystemScope<T>(workspaceId: string, fn: (tx: SystemTx) => Promise<T>): Promise<T>;
}
