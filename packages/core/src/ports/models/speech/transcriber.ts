// Speech to text for a live meeting, with the end of each turn: when someone has
// finished, not just paused, so Eara knows when it may answer.

export type TurnEvent =
  | 'StartOfTurn'
  | 'Update'
  /** Probably done: start preparing an answer, but don't speak yet. */
  | 'EagerEndOfTurn'
  /** Not done after all: drop what was prepared. */
  | 'TurnResumed'
  | 'EndOfTurn';

export interface Turn {
  event: TurnEvent;
  transcript: string;
}

export interface LiveTranscription {
  /** 16 kHz mono 16-bit PCM. */
  send(pcm: Uint8Array): void;
  /** Names to expect (Eara, participants, projects). Takes effect mid-stream. */
  setKeyterms(terms: readonly string[]): void;
  close(): void;
}

export interface LiveTranscriber {
  open(keyterms: readonly string[], onTurn: (turn: Turn) => void): LiveTranscription;
}
