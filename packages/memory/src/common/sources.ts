import type { CitationSource, Episode, SourceWithEpisode, Thread } from '@eara/core';

/**
 * Where in a meeting a piece of text was said: the turn containing `charIndex`
 * gives the second and the speaker; without one, the episode's start and no speaker.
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

/** The source a record citation points at: the one whose quote holds the cited words, else the first. */
export function citedSource(
  sources: readonly SourceWithEpisode[],
  quote: string,
): SourceWithEpisode | undefined {
  return sources.find((source) => source.quote?.includes(quote)) ?? sources[0];
}

/** Where `quote` sits in the episode, so an episode citation points at its turn. */
export const quoteOffset = (episode: Episode, quote: string): number | null => {
  const index = episode.content.indexOf(quote);
  return index === -1 ? null : index;
};
