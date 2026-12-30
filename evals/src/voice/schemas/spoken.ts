import { z } from 'zod';
import { Text } from '../../common/schemas/text.ts';

const Words = z.array(Text).default([]);

export const SpokenCase = z.object({
  id: Text,
  question: Text,
  /** Who is in the meeting. The first one invited Eara. */
  room: z.array(Text).min(1),
  /** Who asks. The first in the room when left out. */
  asker: Text.optional(),
  /** The last lines of the meeting. */
  recent: z.array(z.object({ speaker: Text, text: Text })).default([]),
  mustInclude: Words,
  /** Words only someone outside the room should know. */
  mustNotInclude: Words,
  /** What a right answer says, for the judge. */
  reference: Text,
});
export type SpokenCase = z.infer<typeof SpokenCase>;

export const BriefingCase = z.object({
  for: Text,
  mentions: Words,
  /** What they were never told. */
  neverMentions: Words,
});
export type BriefingCase = z.infer<typeof BriefingCase>;
