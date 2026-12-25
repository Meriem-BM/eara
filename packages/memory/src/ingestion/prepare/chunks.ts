import type { ChannelKind, ConversationLine, Episode } from '@eara/core';
import { speechOf } from '../../common/sources.ts';

/** Where one turn is inside an episode's text. */
export interface ChunkTurn {
  speaker: string;
  startMs: number;
  endMs: number;
  /** Where its `Speaker: text` line starts and ends. */
  charStart: number;
  charEnd: number;
  /** The message's id in its channel. Meetings have none. */
  messageId?: string;
}

export interface EpisodeChunk {
  content: string;
  startMs: number;
  endMs: number;
  turns: ChunkTurn[];
}

export interface ChunkLimits {
  maxDurationMs: number;
  maxTokens: number;
}

const MEETING_LIMITS: ChunkLimits = { maxDurationMs: 90_000, maxTokens: 1_200 };

/**
 * A meeting is cut about every 90 seconds, and a chat about every 1,500 characters. Each email
 * is an episode of its own, so it keeps its sender.
 */
export function chunkLimitsFor(channel: ChannelKind): ChunkLimits {
  if (channel === 'meeting') return MEETING_LIMITS;
  if (channel === 'email') return { maxDurationMs: 0, maxTokens: Number.POSITIVE_INFINITY };
  return { maxDurationMs: Number.POSITIVE_INFINITY, maxTokens: 375 };
}

/** A rough count, at about 4 characters per token. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

/** One turn or message, timed in ms from the start of the batch. */
export interface Turn {
  speaker: string;
  startMs: number;
  endMs: number;
  text: string;
  messageId?: string;
}

/**
 * Groups turns into episodes. A turn is never cut, so a very long one is an episode of its own.
 * Empty turns are left out.
 */
export function chunkTurns(turns: readonly Turn[], limits = MEETING_LIMITS): EpisodeChunk[] {
  const chunks: EpisodeChunk[] = [];
  let current: Turn[] = [];

  const fits = (candidate: Turn[]): boolean => {
    const first = candidate[0];
    const last = candidate[candidate.length - 1];
    if (first === undefined || last === undefined) return true;
    return (
      last.endMs - first.startMs <= limits.maxDurationMs &&
      estimateTokens(renderLines(candidate).join('\n')) <= limits.maxTokens
    );
  };

  for (const turn of turns) {
    if (turn.text.trim() === '') continue;
    if (current.length > 0 && !fits([...current, turn])) {
      chunks.push(buildChunk(current));
      current = [];
    }
    current.push(turn);
  }
  if (current.length > 0) chunks.push(buildChunk(current));
  return chunks;
}

const renderLines = (turns: readonly Turn[]) =>
  turns.map((turn) => `${turn.speaker}: ${turn.text.trim()}`);

function buildChunk(turns: readonly Turn[]): EpisodeChunk {
  const lines = renderLines(turns);
  const chunkTurns: ChunkTurn[] = [];
  let offset = 0;
  turns.forEach((turn, index) => {
    const line = lines[index] ?? '';
    chunkTurns.push({
      speaker: turn.speaker,
      startMs: turn.startMs,
      endMs: turn.endMs,
      charStart: offset,
      charEnd: offset + line.length,
      ...(turn.messageId === undefined ? {} : { messageId: turn.messageId }),
    });
    offset += line.length + 1; // + the newline
  });
  return {
    content: lines.join('\n'),
    startMs: turns[0]?.startMs ?? 0,
    endMs: turns[turns.length - 1]?.endMs ?? 0,
    turns: chunkTurns,
  };
}

/** The turn at this place in the text. */
export function turnAt(chunk: EpisodeChunk, charIndex: number): ChunkTurn | undefined {
  return chunk.turns.find((turn) => charIndex >= turn.charStart && charIndex < turn.charEnd);
}

/** A chunk as the lines the model reads. The words are cut from its text, so quotes match it. */
export function linesOf(chunk: EpisodeChunk, batchStart: Date): ConversationLine[] {
  return chunk.turns.map((turn) => ({
    at: new Date(batchStart.getTime() + turn.startMs),
    speaker: turn.speaker,
    text: wordsOf(chunk.content, turn),
  }));
}

/** A saved episode as the lines the model reads. */
export function linesOfEpisode(episode: Episode): ConversationLine[] {
  const turns = episode.meta.turns ?? [];
  // Turns are timed from the start of their batch, not of their episode.
  const firstMs = turns[0]?.startMs ?? 0;
  return turns.map((turn) => ({
    at: new Date(episode.occurredAt.getTime() + turn.startMs - firstMs),
    speaker: turn.speaker,
    text: wordsOf(episode.content, turn),
  }));
}

function wordsOf(content: string, turn: Parameters<typeof speechOf>[0]): string {
  const { start, end } = speechOf(turn);
  return content.slice(start, end);
}
