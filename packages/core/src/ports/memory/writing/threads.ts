import type {
  ChannelKind,
  Episode,
  EpisodeMeta,
  Thread,
} from '../../../domain/conversation/threads.ts';

// Conversations, and the episodes they are cut into.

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

export interface ThreadWriting {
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
}
