import type { AnswerSurface } from '../../contracts/ask.ts';
import type { Episode } from '../../domain/conversation/threads.ts';
import type { EdgeKind } from '../../domain/memory/edges.ts';
import type { CommitmentState, MemoryRecord, RecordKind } from '../../domain/memory/records.ts';

// Queries and results of the ScopedTx read methods. Like system-commands.ts, they
// never cross a process boundary, so they are plain types.
//
// "Visible" always means: allowed by RLS for the asker. "Current for the asker"
// means: not retracted, and no newer version in the chain that the asker can see.
// It deliberately ignores valid_to, which a version in a private meeting may have
// set: the asker then still sees the latest version visible to them.

/**
 * Which versions count. null: the asker's current view. A date: the latest version
 * the asker can see that was valid and recorded by then. Retracted records never
 * count: retraction means the source meeting was deleted.
 */
export type AsOf = Date | null;

export interface VectorQuery {
  embedding: Float32Array;
  asOf: AsOf;
  limit: number;
}

export interface TextQuery {
  /** Search words; any of them may match. */
  text: string;
  asOf: AsOf;
  limit: number;
}

export interface EntityNameQuery {
  /** Canonical names or aliases, matched case-insensitively. */
  names: readonly string[];
  asOf: AsOf;
  limit: number;
}

export interface PeopleQuery {
  /** Names as people say them: a full name, or a first name matching the start of one. */
  names: readonly string[];
  personIds: readonly string[];
  asOf: AsOf;
  limit: number;
}

export interface ThreadTitleQuery {
  /** Words or phrases a thread title contains ("kickoff", "sales sync"), any case. */
  titles: readonly string[];
  asOf: AsOf;
  limit: number;
}

export interface ScoredRecord {
  record: MemoryRecord;
  /** Cosine similarity to the query embedding. */
  similarity: number;
}

export interface ScoredEpisode {
  episode: Episode;
  similarity: number;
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
  /** As things stood then; now when left out. */
  asOf?: Date;
  limit: number;
}

/** A visible source of a visible record, with its episode. */
/** Someone in a call, as the meeting platform names them. */
export interface MeetingParticipant {
  name: string;
  email: string | null;
}

/** What a meeting is likely to touch: its series, its people's open commitments, its topics. */
export interface MeetingRecordsQuery {
  seriesKey: string | null;
  /** Open commitments held by these people. */
  holderIds: readonly string[];
  /** Entities with one of these names (canonical or alias), case-insensitive. */
  entityNames: readonly string[];
  limit: number;
}

export interface RecordWithEmbedding {
  record: MemoryRecord;
  embedding: Float32Array;
}

export interface SourceWithEpisode {
  recordId: string;
  quote: string | null;
  charStart: number | null;
  charEnd: number | null;
  episode: Episode;
}

export interface EdgeQuery {
  recordIds: readonly string[];
  kinds: readonly EdgeKind[];
  asOf: AsOf;
}

export interface AnswerLog {
  id: string;
  surface: AnswerSurface;
  question: string;
  answer: string;
  abstained: boolean;
  recordIds: readonly string[];
  episodeIds: readonly string[];
  model: string;
  latencyMs: number;
  createdAt: Date;
}
