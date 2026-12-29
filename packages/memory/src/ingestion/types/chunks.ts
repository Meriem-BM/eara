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

/** One turn or message, timed in ms from the start of the batch. */
export interface Turn {
  speaker: string;
  startMs: number;
  endMs: number;
  text: string;
  messageId?: string;
}
