import { AnswerOutput } from '@eara/core';
import { z } from 'zod';

/** Model-facing: ids and quotes as plain strings; their shape is checked afterwards. */
export const AnswerWire = z.object({
  answer: z.string(),
  abstained: z.boolean(),
  citations: z.array(z.object({ id: z.string(), quote: z.string() })),
});
export type AnswerWire = z.infer<typeof AnswerWire>;

const Citation = AnswerOutput.shape.citations.element;

/**
 * A malformed citation (not an id, empty quote) is dropped here; memory then checks
 * the rest against what was retrieved, and abstains if none survive.
 */
export function toAnswerOutput(wire: AnswerWire): AnswerOutput {
  return {
    answer: wire.answer,
    abstained: wire.abstained,
    citations: wire.citations.flatMap((citation) => {
      const parsed = Citation.safeParse(citation);
      return parsed.success ? [parsed.data] : [];
    }),
  };
}
