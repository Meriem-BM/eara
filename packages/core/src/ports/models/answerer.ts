import { z } from 'zod';

// The retrieved items turned into a short answer with citations.
// `version` (e.g. "extract@v1-3fa9c2/<model>", the hash taken from the prompt text) is saved on what the adapter produces, so
// old output can be traced and re-run.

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
  /** Set when the question asks how things stood at a past date. */
  asOf: z.date().optional(),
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

export interface Answerer {
  readonly version: string;
  answer(input: AnswerInput): Promise<AnswerOutput>;
}
