import { z } from 'zod';
import { RecordKind } from '../domain/memory/records.ts';

// The answer to a question with its receipts, and what was found to answer from.

/** Where a piece of memory came from: the meeting, and the moment and speaker inside it. */
export const CitationSource = z.object({
  threadId: z.uuid(),
  threadTitle: z.string().nullable(),
  occurredAt: z.date(),
  startMs: z.number().int().nonnegative().nullable(),
  speaker: z.string().nullable(),
});
export type CitationSource = z.infer<typeof CitationSource>;

/** A receipt from memory, as returned to the asker. */
export const MemoryCitation = z.object({
  type: z.enum(['record', 'episode']),
  id: z.uuid(),
  quote: z.string().min(1),
  /** Null when the conversation it came from has been erased: the memory outlived it. */
  source: CitationSource.nullable(),
});
export type MemoryCitation = z.infer<typeof MemoryCitation>;

/** A public page the answer rests on. */
export const WebCitation = z.object({
  type: z.literal('web'),
  url: z.url({ protocol: /^https?$/ }),
  quote: z.string().min(1),
});
export type WebCitation = z.infer<typeof WebCitation>;

export const Citation = z.discriminatedUnion('type', [MemoryCitation, WebCitation]);
export type Citation = z.infer<typeof Citation>;

export const Answer = z.object({
  answer: z.string(),
  abstained: z.boolean(),
  latencyMs: z.number().nonnegative(),
  citations: z.array(Citation),
  /**
   * The agent run that wrote it, so feedback reaches it. None when a limit refused the
   * question.
   */
  runId: z.uuid().optional(),
});
export type Answer = z.infer<typeof Answer>;

/**
 * What a tool showed the agent that an answer may cite: a record or a transcript
 * excerpt, with the text the model saw. A citation must quote that text exactly.
 */
export const Receipt = z.object({
  type: z.enum(['record', 'episode']),
  id: z.uuid(),
  text: z.string().min(1),
  /** Set for records: an open question lets the agent say "nobody has decided that yet". */
  recordKind: RecordKind.nullable(),
});
export type Receipt = z.infer<typeof Receipt>;

/** One thing a search found, as a model reads it: a record, or a transcript excerpt. */
export interface RetrievedItem {
  id: string;
  type: 'record' | 'episode';
  text: string;
}

/** What memory found for a question, read in the asker's scope: live voice answers from it. */
export interface Findings {
  items: RetrievedItem[];
  /** Where the best match was said. Null when nothing was found. */
  source: CitationSource | null;
}
