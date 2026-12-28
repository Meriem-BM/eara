import type { EdgeKind } from '../../../domain/memory/edges.ts';
import type { Entity } from '../../../domain/memory/entities.ts';
import type {
  CommitmentState,
  MemoryRecord,
  RecordAttrs,
  RecordKind,
} from '../../../domain/memory/records.ts';

// Saving what was learned, and comparing it with what is already known.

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
  saidAt: Date;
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
  saidAt: Date;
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

export interface RecordWriting {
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
  closeRecord(recordId: string, closedAt: Date): Promise<void>;

  /**
   * A commitment's next version, done: same content, attrs, entities and embedding
   * as `targetId`, sourced only from the fulfilling quote. Only commitments.
   */
  insertDoneVersion(version: NewDoneVersion): Promise<MemoryRecord>;

  setRecordAudience(recordId: string, audienceSetId: string): Promise<void>;

  /** Every version of the chain that isn't retracted, oldest first. */
  listLiveVersions(chainId: string): Promise<MemoryRecord[]>;

  /** The kept promise that this record said was done, in its done version. */
  findFulfilledBy(recordId: string): Promise<MemoryRecord | null>;

  listRecordEntities(recordId: string): Promise<Entity[]>;
}
