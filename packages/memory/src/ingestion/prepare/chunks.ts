import type { ChannelKind, ConversationLine, Episode } from '@eara/core';

/** Where one turn sits inside an episode's content. Person ids are attached later, once people are resolved. */
export interface ChunkTurn {
  speaker: string;
  startMs: number;
  endMs: number;
  /** Span of the turn's `Speaker: text` line inside the chunk content. */
  charStart: number;
  charEnd: number;
  /** The channel's id for the message this turn is (chats, email); meetings have none. */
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

/** About 90 seconds, at most ~1,200 tokens. */
const DEFAULT_CHUNK_LIMITS: ChunkLimits = { maxDurationMs: 90_000, maxTokens: 1_200 };

/**
 * Meetings: about 90 seconds. Chats: about 1,500 characters, however long the
 * exchange took. Email: one message per episode, so each keeps its own sender.
 */
export function chunkLimitsFor(channel: ChannelKind): ChunkLimits {
  if (channel === 'meeting') return DEFAULT_CHUNK_LIMITS;
  if (channel === 'email') return { maxDurationMs: 0, maxTokens: Number.POSITIVE_INFINITY };
  return { maxDurationMs: Number.POSITIVE_INFINITY, maxTokens: 375 };
}

/** Rough token count (≈4 characters per token for English). Chunk sizes are approximate by design. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

/** One turn or message, timed in ms from the start of its batch. */
export interface Turn {
  speaker: string;
  startMs: number;
  endMs: number;
  text: string;
  messageId?: string;
}

/**
 * Groups consecutive turns into episodes, splitting only at turn boundaries.
 * A turn that alone exceeds a limit becomes its own episode: turns are never cut.
 * Turns with no text are skipped.
 */
export function chunkTurns(turns: readonly Turn[], limits = DEFAULT_CHUNK_LIMITS): EpisodeChunk[] {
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

/** The turn whose line contains `charIndex`, e.g. to find when a quote was said. */
export function turnAt(chunk: EpisodeChunk, charIndex: number): ChunkTurn | undefined {
  return chunk.turns.find((turn) => charIndex >= turn.charStart && charIndex < turn.charEnd);
}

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
