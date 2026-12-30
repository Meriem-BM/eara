import { z } from 'zod';

export interface PageLink {
  audio(pcm: Uint8Array): void;
  send(
    message: { kind: 'burst'; label: string } | { kind: 'mark'; id: number } | { kind: 'stop' },
  ): void;
}

/** What the page reports. It runs in a browser, so nothing it sends is taken as it comes. */
export const PageMessage = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('playback'),
    event: z.enum(['started', 'ended', 'stopped', 'heldBack']),
  }),
  z.object({ kind: z.literal('played'), id: z.number().int() }),
  z.object({ kind: z.literal('talkedOver'), voicedMs: z.number().nonnegative() }),
]);
export type PageMessage = z.infer<typeof PageMessage>;
