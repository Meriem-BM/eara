import { z } from 'zod';

// What Recall sends (API v1, December 2026). Only the fields used are read, and anything
// else in a payload is ignored.

export const Participant = z.looseObject({
  id: z.number().int(),
  name: z.string().nullable(),
  email: z.string().nullable().optional(),
});

export const Word = z.looseObject({
  text: z.string(),
  start_timestamp: z.looseObject({ relative: z.number() }),
  end_timestamp: z.looseObject({ relative: z.number() }).nullable(),
});

/** The final transcript Recall makes after the call: one entry per utterance. */
export const RecallTranscript = z.array(
  z.looseObject({ participant: Participant, words: z.array(Word) }),
);
export type RecallTranscript = z.infer<typeof RecallTranscript>;

/** A name for a participant the platform didn't name (a dial-in, say). */
export const nameOf = (participant: z.infer<typeof Participant>): string =>
  participant.name?.trim() || `Participant ${participant.id}`;

export const textOf = (words: readonly z.infer<typeof Word>[]): string =>
  words.map((word) => word.text).join(' ');
