import type { z } from 'zod';
import type { Participant, Word } from '../schemas/transcript.ts';

// What Recall sends (API v1, December 2026). Only the fields used are read, and anything
// else in a payload is ignored.

/** A name for a participant the platform didn't name (a dial-in, say). */
export const nameOf = (participant: z.infer<typeof Participant>): string =>
  participant.name?.trim() || `Participant ${participant.id}`;

export const textOf = (words: readonly z.infer<typeof Word>[]): string =>
  words.map((word) => word.text).join(' ');
