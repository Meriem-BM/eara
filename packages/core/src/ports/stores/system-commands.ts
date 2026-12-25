import type { InboundMessage } from '../../contracts/conversation.ts';
import type { IdentityKind, Person } from '../../domain/conversation/people.ts';
import type { ChannelKind, EpisodeMeta } from '../../domain/conversation/threads.ts';
import type { EdgeKind } from '../../domain/memory/edges.ts';
import type { Entity, EntityKind } from '../../domain/memory/entities.ts';
import type {
  CommitmentState,
  MemoryRecord,
  RecordAttrs,
  RecordKind,
} from '../../domain/memory/records.ts';

// Commands and results of the SystemTx port. They never cross a process boundary
// (memory builds them, storage writes them), so they are plain types, not Zod schemas.
// Ids and times come from the Ids and Clock ports, so tests are deterministic.

export interface NewIdentity {
  kind: IdentityKind;
  /** Normalised: lowercased email, trimmed lowercased name. */
  value: string;
  /** Below 1 = auto-matched, needs confirmation. */
  confidence: number;
}

export interface NewContact {
  id: string;
  displayName: string;
  identities: readonly NewIdentity[];
  createdAt: Date;
}

export interface NewPersonIdentity extends NewIdentity {
  personId: string;
}

/** A chat or an address linked to a workspace by a member. */
export interface NewConnection {
  id: string;
  channel: ChannelKind;
  externalRef: string;
  ownerId: string;
  /** A group or channel others write in. */
  shared: boolean;
  createdAt: Date;
}

export interface NewInboundRow {
  id: string;
  connectionId: string;
  channel: ChannelKind;
  threadExternalId: string;
  messageExternalId: string;
  payload: InboundMessage;
  receivedAt: Date;
}

/** A buffered message claimed for processing. */
export interface InboundRow {
  id: string;
  payload: InboundMessage;
  receivedAt: Date;
  /** Tries so far, and when the last one was. Null before the first. */
  attempts: number;
  triedAt: Date | null;
}

export type InboundOutcome = 'processed' | 'retry';

/** A person found for an identity or display-name lookup, with the value that matched. */
export interface PersonMatch {
  value: string;
  person: Person;
}

export interface NewThread {
  id: string;
  channel: ChannelKind;
  externalId: string;
  title: string | null;
  seriesKey: string | null;
  startedAt: Date | null;
  audienceSetId: string;
  /** Company knowledge: shared with members who join later too. */
  sharedWithCompany: boolean;
}

export interface NewEpisode {
  id: string;
  threadId: string;
  channel: ChannelKind;
  authorId: string | null;
  audienceSetId: string;
  occurredAt: Date;
  ingestedAt: Date;
  content: string;
  contentHash: string;
  startMs: number | null;
  endMs: number | null;
  meta: EpisodeMeta;
  embedding: Float32Array;
}

export interface NewEntity {
  id: string;
  kind: EntityKind;
  canonicalName: string;
  embedding: Float32Array;
  createdAt: Date;
}

/** An entity found by canonical name or alias, with the name that matched. */
export interface EntityMatch {
  name: string;
  entity: Entity;
}

/** Current records that share an entity with a candidate, or are semantically close to it. */
export interface CandidateQuery {
  entityIds: readonly string[];
  embedding: Float32Array;
  minSimilarity: number;
  limit: number;
}

export interface NewRecordSource {
  episodeId: string;
  quote: string;
  charStart: number;
  charEnd: number;
}

export interface NewRecord {
  id: string;
  kind: RecordKind;
  content: string;
  attrs: RecordAttrs;
  assertedBy: string | null;
  heldBy: string | null;
  commitmentState: CommitmentState | null;
  audienceSetId: string;
  chainId: string;
  version: number;
  validFrom: Date;
  recordedAt: Date;
  confidence: number;
  extractor: string;
  embedText: string;
  embedding: Float32Array;
  entityIds: readonly string[];
  source: NewRecordSource;
}

export interface NewDoneVersion {
  version: number;
  targetId: string;
  id: string;
  audienceSetId: string;
  validFrom: Date;
  recordedAt: Date;
  extractor: string;
  source: NewRecordSource;
}

export interface NewEdge {
  fromId: string;
  toId: string;
  kind: EdgeKind;
  createdBy: string;
  confidence: number;
  recordedAt: Date;
}

/** One source of a record: where it is, and the words in it. */
export interface SourceLocation {
  episodeId: string;
  threadId: string;
  audienceSetId: string;
  quote: string | null;
  charStart: number | null;
  charEnd: number | null;
}

/**
 * Which records: these ones, those with a source in a thread or in these episodes, or
 * those exactly these audiences see.
 */
export type RecordsBy =
  | { recordIds: readonly string[] }
  | { audienceSetIds: readonly string[] }
  | { episodeIds: readonly string[] }
  | { threadId: string };

/** An episode with words taken out: its text, and what is worked out from it. */
export interface EpisodeRewrite {
  id: string;
  content: string;
  contentHash: string;
  embedding: Float32Array;
}

/** A message in the buffer, waiting or already read. */
export interface BufferedMessage {
  id: string;
  /** Not read into memory yet. */
  waiting: boolean;
  payload: InboundMessage;
}

/** What to take out of the agent's runs: those that read these items, or hold these words. */
export interface ForgottenInRuns {
  /** Whoever's run read or cited one of these. */
  itemIds: readonly string[];
  /** Who asked to forget: their own runs that hold the words go too. */
  personId: string;
  words: readonly string[];
}

export interface RecordWithSources {
  record: MemoryRecord;
  sources: readonly SourceLocation[];
}
