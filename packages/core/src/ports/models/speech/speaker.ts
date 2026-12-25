// Text to speech for a live meeting: one stream kept open for the whole meeting,
// so the first word of an answer doesn't wait for a connection.

export interface SpeechStream {
  say(text: string): void;
  /** Speak what was said so far without waiting for more. */
  flush(): void;
  /** Stop at once: nothing said before this is spoken. */
  clear(): void;
  close(): void;
}

export interface Speaker {
  /** `onAudio` gets 16 kHz mono 16-bit PCM as it is made. */
  open(onAudio: (pcm: Uint8Array) => void): SpeechStream;
}
