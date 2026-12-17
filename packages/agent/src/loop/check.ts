import type { Citation, Receipt } from '@eara/core';
import { z } from 'zod';
import type { Ledger } from './ledger.ts';

export const NOTHING_YET = "I don't have anything on that yet.";
export const NOT_DECIDED = 'Nobody has decided that yet.';

/** The `answer` tool's input: how the model finishes a run. */
export const AnswerInput = z.object({
  citations: z
    .array(
      z.object({
        ref: z
          .string()
          .describe('The ref of an item a tool returned in this conversation, e.g. m3.'),
        quote: z
          .string()
          .min(1)
          .describe("A short excerpt copied character for character from that item's text."),
      }),
    )
    .describe('One per fact in the answer. Empty when abstaining.'),
  answer: z.string().describe('One to three plain sentences; the direct answer first.'),
  abstained: z.boolean().describe('True only when nothing found states what was asked.'),
});
export type AnswerInput = z.infer<typeof AnswerInput>;

export interface CheckedReply {
  answer: string;
  abstained: boolean;
  citations: Citation[];
}

/**
 * The model's citations are claims. A citation survives only if its ref is something
 * this run's tools returned and memory confirms the quote, read again in the asker's
 * scope. An answer with no citation left is an abstention, whatever the model said,
 * so nothing unsupported reaches anyone.
 */
export async function checkReply(
  ledger: Ledger,
  output: AnswerInput,
  cite: (cited: { receipt: Receipt; quote: string }[]) => Promise<Citation[]>,
): Promise<CheckedReply> {
  const cited = output.abstained
    ? []
    : output.citations.flatMap(({ ref, quote }) => {
        const receipt = ledger.get(ref);
        return receipt === undefined ? [] : [{ receipt, quote }];
      });
  const citations = cited.length === 0 ? [] : await cite(cited);
  if (citations.length === 0) return { answer: abstention(ledger), abstained: true, citations: [] };
  return { answer: output.answer, abstained: false, citations };
}

/** "Not decided" only when the run found an open question on it. */
const abstention = (ledger: Ledger) =>
  ledger.all().some((receipt) => receipt.recordKind === 'question') ? NOT_DECIDED : NOTHING_YET;
