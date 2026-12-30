// Speaking an answer in a live meeting: streamed in pieces short enough to start
// speaking at once, from what memory already found (no tool round trip).

export interface VoiceAnswerInput {
  question: string;
  /** Their name in the meeting. Null when we can't tell. */
  asker: string | null;
  /** Recent lines of the meeting, with who said them, oldest first. */
  recent: readonly { speaker: string; text: string }[];
  /** What memory found for the question. Empty when nothing fits. */
  found: string;
  /** Names memory and the room know: misheard ones in the question are matched to these. */
  names: readonly string[];
  /** Whether it may hand over what one search can't answer. Never with someone unknown there. */
  canHandOver: boolean;
}

export interface VoiceAnswer {
  text: string;
  /** What it is about, in a few words, when the agent should do it. Null when it is answered. */
  handOver: { topic: string } | null;
}

export interface VoiceAnswerer {
  readonly version: string;
  /**
   * Calls `onPiece` with each piece as soon as it can be spoken. Resolves with the whole
   * answer.
   */
  stream(
    input: VoiceAnswerInput,
    onPiece: (piece: string) => void,
    signal: AbortSignal,
  ): Promise<VoiceAnswer>;
}
