import type { ConversationLine } from '@eara/core';
import type { EpisodeChunk } from './chunk.ts';

/**
 * A meeting chunk as the channel-neutral lines extraction reads: each turn with its
 * time and speaker, and its text sliced from the chunk content so quotes still match it.
 */
export function linesOf(chunk: EpisodeChunk, meetingStart: Date): ConversationLine[] {
  return chunk.turns.map((turn) => ({
    at: new Date(meetingStart.getTime() + turn.startMs),
    speaker: turn.speaker,
    text: chunk.content.slice(turn.charStart + turn.speaker.length + 2, turn.charEnd),
  }));
}
