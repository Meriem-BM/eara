import type { Episode } from '../../../domain/conversation/threads.ts';
import type { MemoryRecord } from '../../../domain/memory/records.ts';

// Forgetting: rows stay so links to them still work, but their words are gone for good.

/** One source of a record: where it is, and the words in it. */
export interface SourceLocation {
  episodeId: string;
  threadId: string;
  audienceSetId: string;
  quote: string | null;
  charStart: number | null;
  charEnd: number | null;
}

export interface RecordWithSources {
  record: MemoryRecord;
  sources: readonly SourceLocation[];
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

export interface ErasingWriting {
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
}
