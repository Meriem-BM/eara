import { z } from 'zod';

import { ChannelKind } from '../../domain/conversation/threads.ts';
import { EntityKind } from '../../domain/memory/entities.ts';
import { RecordKind } from '../../domain/memory/records.ts';

// Conversation text in (a meeting, an email thread, a chat), candidate records out.
// Every channel arrives the same way: lines with a time and a speaker. Adapters must parse
// the model reply into ExtractionOutput; code then checks quotes and speakers.
// `version` (e.g. "extract@v1-3fa9c2/<model>", the hash taken from the prompt text) is saved on what the adapter produces, so
// old output can be traced and re-run.

/** One turn, email or message. `text` is copied exactly from the stored episode, so quotes from it can be checked. */
export const ConversationLine = z.object({
  at: z.date(),
  speaker: z.string().min(1),
  text: z.string().min(1),
});
export type ConversationLine = z.infer<typeof ConversationLine>;

export const ExtractionInput = z.object({
  channel: ChannelKind,
  /** A meeting or email subject; null for a chat without one. */
  title: z.string().min(1).nullable(),
  participants: z.array(z.string().min(1)),
  episode: z.array(ConversationLine).min(1),
  /** Context only: nothing may be extracted from it. Empty at the start of a thread. */
  previousEpisode: z.array(ConversationLine),
});
export type ExtractionInput = z.infer<typeof ExtractionInput>;

/** A project, client, product, ... mentioned by a record. The kind is needed to create it. */
export const ExtractedEntity = z.object({
  name: z.string().min(1),
  kind: EntityKind,
});
export type ExtractedEntity = z.infer<typeof ExtractedEntity>;

export const ExtractedRecord = z.object({
  kind: RecordKind,
  content: z.string().min(1),
  /** Must be an exact substring of the episode text; checked in code. */
  quote: z.string().min(1),
  speaker: z.string().min(1),
  /** A speaker name, or 'group' for an agreed position. */
  heldBy: z.string().min(1),
  entities: z.array(ExtractedEntity),
  dueDate: z.iso.date().optional(),
  validFrom: z.iso.datetime({ offset: true }).optional(),
  confidence: z.number().min(0).max(1),
});
export type ExtractedRecord = z.infer<typeof ExtractedRecord>;

export const ExtractionOutput = z.object({
  records: z.array(ExtractedRecord),
});
export type ExtractionOutput = z.infer<typeof ExtractionOutput>;

export interface Extractor {
  readonly version: string;
  extract(input: ExtractionInput): Promise<ExtractionOutput>;
}
