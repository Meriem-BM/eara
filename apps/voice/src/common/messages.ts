export interface PageLink {
  audio(pcm: Uint8Array): void;
  send(
    message: { kind: 'burst'; label: string } | { kind: 'mark'; id: number } | { kind: 'stop' },
  ): void;
}

export type PageMessage =
  | { kind: 'playback'; event: 'started' | 'ended' | 'stopped' }
  | { kind: 'played'; id: number }
  | { kind: 'talkedOver'; voicedMs: number };
