import type { Episode, Thread } from '../../../domain/conversation/threads.ts';
import type { TextQuery, VectorQuery } from './search.ts';

// Conversations and their excerpts.

export interface ScoredEpisode {
  episode: Episode;
  similarity: number;
}

export interface ConversationReading {
  /**
   * The thread if the asker is in its audience, else null. "Not visible" and
   * "doesn't exist" are deliberately the same answer, so nothing leaks.
   */
  findVisibleThread(threadId: string): Promise<Thread | null>;

  listVisibleThreads(threadIds: readonly string[]): Promise<Thread[]>;

  /** Nearest visible, non-deleted episodes first. With `asOf`, none that happened after it. */
  searchEpisodesByVector(query: VectorQuery): Promise<ScoredEpisode[]>;

  searchEpisodesByText(query: TextQuery): Promise<Episode[]>;

  /** Visible, non-deleted episodes by id, in no order. */
  getEpisodes(episodeIds: readonly string[]): Promise<Episode[]>;

  /** Everything visible that was said in a conversation, in order. */
  listEpisodesOf(threadId: string): Promise<Episode[]>;
}
