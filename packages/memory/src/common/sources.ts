import type { CitationSource, Episode, ScopedTx, SourceWithEpisode, Thread } from '@eara/core';

/** The conversations these episodes are from, by id. */
export async function threadsOf(
  tx: ScopedTx,
  episodes: readonly Episode[],
): Promise<Map<string, Thread>> {
  const ids = new Set(episodes.map((episode) => episode.threadId));
  const threads = await tx.listVisibleThreads([...ids]);
  return new Map(threads.map((thread) => [thread.id, thread]));
}

/**
 * Where the words at `charIndex` were said, by whom and at which second. Without an index, it is
 * the start of the episode, with no speaker.
 */
export function describeSource(
  episode: Episode,
  threads: ReadonlyMap<string, Thread>,
  charIndex: number | null,
): CitationSource {
  const turn =
    charIndex === null
      ? undefined
      : episode.meta.turns?.find((t) => charIndex >= t.charStart && charIndex < t.charEnd);
  return {
    threadId: episode.threadId,
    threadTitle: threads.get(episode.threadId)?.title ?? null,
    occurredAt: episode.occurredAt,
    startMs: turn?.startMs ?? episode.startMs,
    speaker: turn?.speaker ?? null,
  };
}

/** The source with these words, or the first one. */
export function citedSource(
  sources: readonly SourceWithEpisode[],
  quote: string,
): SourceWithEpisode | undefined {
  return sources.find((source) => source.quote?.includes(quote)) ?? sources[0];
}

/** Where a turn's words are, without its speaker's name. */
export const speechOf = (turn: { speaker: string; charStart: number; charEnd: number }) => ({
  start: turn.charStart + turn.speaker.length + 2,
  end: turn.charEnd,
});

/** Where a quote is in an episode, or null. */
export const quoteOffset = (episode: Episode, quote: string): number | null => {
  const index = episode.content.indexOf(quote);
  return index === -1 ? null : index;
};
