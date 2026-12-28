import { z } from 'zod';

// What the team remembers: one versioned statement each, with its sources.

export const RecordKind = z.enum([
  'decision',
  'commitment',
  'claim',
  'question',
  'preference',
  'status',
  'risk',
]);
export type RecordKind = z.infer<typeof RecordKind>;

export const CommitmentState = z.enum(['open', 'done', 'dropped', 'overdue']);
export type CommitmentState = z.infer<typeof CommitmentState>;

export const RecordAttrs = z.looseObject({
  dueDate: z.iso.date().optional(),
});
export type RecordAttrs = z.infer<typeof RecordAttrs>;

export const MemoryRecord = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  kind: RecordKind,
  /** One self-contained sentence with absolute dates. */
  content: z.string().min(1),
  attrs: RecordAttrs,
  assertedBy: z.uuid().nullable(),
  /** null = the group's position, not one person's. */
  heldBy: z.uuid().nullable(),
  commitmentState: CommitmentState.nullable(),
  audienceSetId: z.uuid(),
  chainId: z.uuid(),
  version: z.number().int().positive(),
  /** `valid_from` in the database. A date it starts on is in `content`. */
  saidAt: z.date(),
  /** `valid_to` in the database: when the next version replaced it. */
  closedAt: z.date().nullable(),
  recordedAt: z.date(),
  retractedAt: z.date().nullable(),
  confidence: z.number().min(0).max(1),
  /** Adapter version that produced it, e.g. "extract@v1/<model>". */
  extractor: z.string().min(1),
});
export type MemoryRecord = z.infer<typeof MemoryRecord>;

export interface RecordWithEmbedding {
  record: MemoryRecord;
  embedding: Float32Array;
}
