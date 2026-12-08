import { z } from 'zod';

/** A receipt as returned to the asker (SPEC §6 step 8). */
export const Citation = z.object({
  type: z.enum(['record', 'episode']),
  id: z.uuid(),
  quote: z.string().min(1),
  source: z.object({
    threadId: z.uuid(),
    threadTitle: z.string().nullable(),
    occurredAt: z.date(),
    startMs: z.number().int().nonnegative().nullable(),
    speaker: z.string().nullable(),
  }),
});
export type Citation = z.infer<typeof Citation>;

export const Answer = z.object({
  answer: z.string(),
  abstained: z.boolean(),
  latencyMs: z.number().nonnegative(),
  citations: z.array(Citation),
});
export type Answer = z.infer<typeof Answer>;

export const AskInput = z.object({
  question: z.string().min(1),
  asOf: z.date().optional(),
});
export type AskInput = z.infer<typeof AskInput>;
