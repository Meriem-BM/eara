import { EntityKind, ExtractedRecord, type ExtractionOutput, RecordKind } from '@eara/core';
import { z } from 'zod';

/**
 * What the model fills in. Structured-output providers need every field present,
 * so "not given" is null here rather than a missing key; ranges and date formats
 * are checked afterwards against the core schema.
 */
export const ExtractWire = z.object({
  records: z.array(
    z.object({
      kind: RecordKind,
      content: z.string(),
      quote: z.string(),
      speaker: z.string(),
      heldBy: z.string(),
      entities: z.array(z.object({ name: z.string(), kind: EntityKind })),
      dueDate: z.string().nullable(),
      validFrom: z.string().nullable(),
      confidence: z.number(),
    }),
  ),
});
export type ExtractWire = z.infer<typeof ExtractWire>;

/**
 * Each record is parsed on its own: one malformed record (a bad date, an empty
 * quote) is dropped instead of failing the whole meeting.
 */
export function toExtractionOutput(wire: ExtractWire): ExtractionOutput {
  const records = wire.records.flatMap(({ dueDate, validFrom, ...record }) => {
    const parsed = ExtractedRecord.safeParse({
      ...record,
      ...(dueDate === null ? {} : { dueDate }),
      ...(validFrom === null ? {} : { validFrom }),
    });
    return parsed.success ? [parsed.data] : [];
  });
  return { records };
}
