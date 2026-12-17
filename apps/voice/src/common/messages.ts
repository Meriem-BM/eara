export interface PageLink {
  audio(pcm: Uint8Array): void;
  send(message: { kind: 'burst'; label: string } | { kind: 'stop' }): void;
}

export type PageMessage =
  | { kind: 'playback'; event: 'started' | 'ended' | 'stopped' }
  | { kind: 'talkedOver'; voicedMs: number };
