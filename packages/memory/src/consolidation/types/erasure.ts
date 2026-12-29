import type { BufferedMessage, Episode, MemoryRecord, RecordWithSources } from '@eara/core';

/** Part of an episode's text. */
export interface Span {
  start: number;
  end: number;
}

/** The parts to cover in each episode, by its id. */
export type SpansByEpisode = ReadonlyMap<string, readonly Span[]>;

/** What the asker wants forgotten and is allowed to forget. */
export interface Chosen {
  records: RecordWithSources[];
  /** Messages we haven't read yet. */
  waiting: BufferedMessage[];
  /** Messages we have already read, and where they are. */
  messages: { episode: Episode; spans: Span[] }[];
}

/** Everything that has to change. */
export interface Erasure {
  removal: RemovalPlan;
  rewrites: { episode: Episode; content: string }[];
  /** Episodes with nothing left in them. */
  emptied: Episode[];
  /** Other records that quote the same words. They stay, without the quote. */
  unquote: { recordId: string; episodeId: string }[];
  waiting: BufferedMessage[];
  words: string[];
}

export interface RemovalPlan {
  /** Records with no source left. They go too. */
  retract: MemoryRecord[];
  /** Records that still have another source. They stay without the erased ones. */
  detach: {
    record: MemoryRecord;
    episodeIds: string[];
    /** Who can see each source that is left. Only people who can see them all see the record. */
    remainingAudienceSetIds: string[];
  }[];
  /** Records whose current version goes, so the version before it is current again. */
  reopenChains: { chainId: string; version: number }[];
}
