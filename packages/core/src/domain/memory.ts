import { z } from 'zod';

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

export const EdgeKind = z.enum([
  'supersedes',
  'contradicts',
  'refines',
  'fulfills',
  'depends_on',
  'duplicates',
  'answers',
]);
export type EdgeKind = z.infer<typeof EdgeKind>;

export const EntityKind = z.enum([
  'project',
  'client',
  'product',
  'topic',
  'document',
  'team',
  'place',
]);
export type EntityKind = z.infer<typeof EntityKind>;

export const RecordAttrs = z.looseObject({
  dueDate: z.iso.date().optional(),
  ownerId: z.uuid().optional(),
  amount: z.number().optional(),
  currency: z.string().optional(),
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
  validFrom: z.date(),
  validTo: z.date().nullable(),
  recordedAt: z.date(),
  retractedAt: z.date().nullable(),
  confidence: z.number().min(0).max(1),
  /** Adapter version that produced it, e.g. "extract@v1/<model>". */
  extractor: z.string().min(1),
});
export type MemoryRecord = z.infer<typeof MemoryRecord>;

export const RecordSource = z.object({
  recordId: z.uuid(),
  episodeId: z.uuid(),
  quote: z.string().nullable(),
  charStart: z.number().int().nonnegative().nullable(),
  charEnd: z.number().int().nonnegative().nullable(),
});
export type RecordSource = z.infer<typeof RecordSource>;

export const RecordEdge = z.object({
  fromId: z.uuid(),
  toId: z.uuid(),
  kind: EdgeKind,
  createdBy: z.string().min(1),
  confidence: z.number().min(0).max(1),
  /** Only meaningful for 'contradicts': has someone settled it? */
  resolved: z.boolean(),
  recordedAt: z.date(),
});
export type RecordEdge = z.infer<typeof RecordEdge>;

export const Entity = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  kind: EntityKind,
  canonicalName: z.string().min(1),
  description: z.string().nullable(),
  mergedInto: z.uuid().nullable(),
  createdAt: z.date(),
});
export type Entity = z.infer<typeof Entity>;
