import { z } from 'zod';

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

/** Everyone who was in the call, also who never spoke. Recall leaves out its own bot. */
export const Participants = z.array(Participant);

export type Participants = z.infer<typeof Participants>;
