import { z } from 'zod';

// How records relate: one replaces, contradicts, refines or fulfils another.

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
