import { z } from 'zod';

import { EntityKind } from '../../domain/memory/entities.ts';
import { RecordKind } from '../../domain/memory/records.ts';

// Meeting text in, candidate records out. Adapters must parse
// the model reply into ExtractionOutput; code then checks quotes and speakers.
// `version` (e.g. "extract@v1/<model>") is saved on what the adapter produces, so
// old output can be traced and re-run.

export const ExtractionInput = z.object({
  episodeText: z.string().min(1),
  /** Context only: nothing may be extracted from it. */
  previousEpisodeText: z.string().nullable(),
  meetingTitle: z.string().min(1),
  meetingDate: z.date(),
  attendees: z.array(z.string().min(1)),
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
