import { z } from 'zod';

import { MemoryRecord } from '../../domain/memory/records.ts';
import { ExtractedRecord } from './extractor.ts';

// A new record against what memory already holds.
// `version` (e.g. "extract@v1-3fa9c2/<model>", the hash taken from the prompt text) is saved on what the adapter produces, so
// old output can be traced and re-run.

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
    /** supersedes only: other existing records the change also makes obsolete. */
    alsoReplaces: z.array(z.uuid()).optional(),
    reason: z.string(),
  }),
]);
export type ResolveOutput = z.infer<typeof ResolveOutput>;

export interface Resolver {
  readonly version: string;
  classify(input: ResolveInput): Promise<ResolveOutput>;
}
