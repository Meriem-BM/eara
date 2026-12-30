// Text to speech for a live meeting: one stream kept open for the whole meeting,
// so the first word of an answer doesn't wait for a connection.

export interface SpeechStream {
  /** Speaks it at once, without waiting for more. */
  say(text: string): void;
  /** Stop at once: nothing said before this is spoken. */
  clear(): void;
  close(): void;
}

export interface Speaker {
  /**
   * `onAudio` gets 16 kHz mono 16-bit PCM as it is made, and `onSpoken` is called after the last
   * sound of each `say`.
   */
  open(onAudio: (pcm: Uint8Array) => void, onSpoken: () => void): SpeechStream;
}
