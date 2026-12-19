import { z } from 'zod';

// Asking memory a question: what comes in, and the answer with receipts.

export const AskInput = z.object({
  question: z.string().min(1),
  asOf: z.date().optional(),
});
export type AskInput = z.infer<typeof AskInput>;

/** Where a piece of memory came from: the meeting, and the moment and speaker inside it. */
export const CitationSource = z.object({
  threadId: z.uuid(),
  threadTitle: z.string().nullable(),
  occurredAt: z.date(),
  startMs: z.number().int().nonnegative().nullable(),
  speaker: z.string().nullable(),
});
export type CitationSource = z.infer<typeof CitationSource>;

/** A receipt as returned to the asker. */
export const Citation = z.object({
  type: z.enum(['record', 'episode']),
  id: z.uuid(),
  quote: z.string().min(1),
  source: CitationSource,
});
export type Citation = z.infer<typeof Citation>;

export const Answer = z.object({
  answer: z.string(),
  abstained: z.boolean(),
  latencyMs: z.number().nonnegative(),
  citations: z.array(Citation),
  /** The agent run that wrote it, so feedback on the reply reaches the run; none from ask. */
  runId: z.uuid().optional(),
});
export type Answer = z.infer<typeof Answer>;

/** Where a question was asked from; saved on the answer. */
export type AnswerSurface =
  | 'api'
  | 'cli'
  | 'eval'
  | 'telegram'
  | 'slack'
  | 'discord'
  | 'email'
  | 'briefing'
  | 'voice';
