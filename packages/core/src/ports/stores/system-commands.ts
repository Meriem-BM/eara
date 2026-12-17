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
  /** Tries so far, and when the last one was; null before the first. */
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

/** Where one source of a record lives: what deletion needs to decide retract vs keep. */
export interface SourceLocation {
  episodeId: string;
  threadId: string;
  audienceSetId: string;
}

export interface RecordWithSources {
  record: MemoryRecord;
  sources: readonly SourceLocation[];
}
