import { AnswerOutput } from '@eara/core';
import { z } from 'zod';

/**
 * Model-facing. Citations come first: the model picks its evidence, then writes the
 * answer from it. Items are cited by their number; the quote is checked afterwards.
 */
export const AnswerWire = z.object({
  citations: z.array(z.object({ item: z.number(), quote: z.string() })),
  answer: z.string(),
  abstained: z.boolean(),
});
export type AnswerWire = z.infer<typeof AnswerWire>;

const Citation = AnswerOutput.shape.citations.element;

/**
 * Maps item numbers back to ids. A citation of an unknown item or with an empty quote
 * is dropped here; memory then checks the rest against what was retrieved, and
 * abstains if none survive.
 */
export function toAnswerOutput(wire: AnswerWire, ids: readonly string[]): AnswerOutput {
  return {
    answer: wire.answer,
    abstained: wire.abstained,
    citations: wire.citations.flatMap((citation) => {
      const id = Number.isInteger(citation.item) ? ids[citation.item - 1] : undefined;
      const parsed = Citation.safeParse({ id, quote: citation.quote });
      return parsed.success ? [parsed.data] : [];
    }),
  };
}
