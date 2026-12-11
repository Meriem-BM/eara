import type { TranscriptInput } from '@eara/core';

/** Where one turn sits inside an episode's content. Person ids are attached later, once people are resolved. */
export interface ChunkTurn {
  speaker: string;
  startMs: number;
  endMs: number;
  /** Span of the turn's `Speaker: text` line inside the chunk content. */
  charStart: number;
  charEnd: number;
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

/** Rough token count (≈4 characters per token for English). Chunk sizes are approximate by design. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

type Turn = TranscriptInput['turns'][number];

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
