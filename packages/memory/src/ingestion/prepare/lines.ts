import type { ConversationLine, Episode } from '@eara/core';
import type { EpisodeChunk } from './chunk.ts';

/**
 * A chunk as the channel-neutral lines extraction reads: each turn with its time
 * and speaker, and its text sliced from the chunk content so quotes still match it.
 */
export function linesOf(chunk: EpisodeChunk, batchStart: Date): ConversationLine[] {
  return chunk.turns.map((turn) => ({
    at: new Date(batchStart.getTime() + turn.startMs),
    speaker: turn.speaker,
    text: chunk.content.slice(turn.charStart + turn.speaker.length + 2, turn.charEnd),
  }));
}

/**
 * A stored episode as lines, for the context of the batch that follows it. Its turns
 * are timed from their own batch's start, so times are counted from the episode's.
 */
export function linesOfEpisode(episode: Episode): ConversationLine[] {
  const turns = episode.meta.turns ?? [];
  const firstMs = turns[0]?.startMs ?? 0;
  return turns.map((turn) => ({
    at: new Date(episode.occurredAt.getTime() + turn.startMs - firstMs),
    speaker: turn.speaker,
    text: episode.content.slice(turn.charStart + turn.speaker.length + 2, turn.charEnd),
  }));
}
