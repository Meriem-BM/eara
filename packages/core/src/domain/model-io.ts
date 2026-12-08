import { z } from 'zod';
import { EntityKind, MemoryRecord, RecordKind } from './memory.ts';

// Inputs and outputs of the model-backed ports. Outputs are what every adapter
// must parse model responses into (SPEC §5.2 step 6, step 8; §6 steps 1 and 5).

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

export const ResolveInput = z.object({
  candidate: ExtractedRecord,
  existing: z.array(MemoryRecord).max(8),
});
export type ResolveInput = z.infer<typeof ResolveInput>;

export const ResolveOutput = z.discriminatedUnion('result', [
  z.object({ result: z.literal('new'), reason: z.string() }),
  z.object({
    result: z.enum(['duplicate', 'supersedes', 'contradicts', 'refines', 'fulfills']),
    /** Must be one of the ids in `existing`; checked in code. */
    targetId: z.uuid(),
    reason: z.string(),
  }),
]);
export type ResolveOutput = z.infer<typeof ResolveOutput>;

export const QueryPlan = z.object({
  searchText: z.string().min(1),
  entities: z.array(z.string().min(1)),
  kinds: z.array(RecordKind),
  timeRef: z.object({
    asOf: z.iso.datetime({ offset: true }).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
  }),
  wantsHistory: z.boolean(),
});
export type QueryPlan = z.infer<typeof QueryPlan>;

export const RetrievedItem = z.object({
  id: z.uuid(),
  type: z.enum(['record', 'episode']),
  text: z.string().min(1),
});
export type RetrievedItem = z.infer<typeof RetrievedItem>;

export const AnswerInput = z.object({
  question: z.string().min(1),
  askerName: z.string().min(1),
  today: z.date(),
  items: z.array(RetrievedItem),
});
export type AnswerInput = z.infer<typeof AnswerInput>;

export const AnswerOutput = z.object({
  answer: z.string(),
  abstained: z.boolean(),
  /** Ids must be in the retrieved set and quotes must be substrings; checked in code. */
  citations: z.array(z.object({ id: z.uuid(), quote: z.string().min(1) })),
});
export type AnswerOutput = z.infer<typeof AnswerOutput>;
