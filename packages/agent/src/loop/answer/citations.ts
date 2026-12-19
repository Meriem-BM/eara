import type { Citation, Receipt } from '@eara/core';
import type { AnswerInput } from '../../tools/run/finish.ts';
import type { Ledger } from './ledger.ts';

export const NOTHING_YET = "I don't have anything on that yet.";
export const NOT_DECIDED = 'Nobody has decided that yet.';

export interface CheckedReply {
  answer: string;
  abstained: boolean;
  citations: Citation[];
  /**
   * The model's citations that failed the check. A calendar or live one that passed
   * isn't shown, but isn't rejected either.
   */
  rejected: number;
}

/**
 * The model's citations are claims. A citation survives only if its ref is something
 * this run's tools returned and memory confirms the quote, read again in the asker's
 * scope. A quote from the asker's calendar, or from what an outside tool returned in
 * this run, supports an answer too, but isn't a source to show. An answer with nothing left to support it is an abstention, whatever the model
 * said, so nothing unsupported reaches anyone.
 */
export async function checkReply(
  ledger: Ledger,
  output: AnswerInput,
  cite: (cited: { receipt: Receipt; quote: string }[]) => Promise<Citation[]>,
  where: { shared: boolean } = { shared: false },
): Promise<CheckedReply> {
  const cited = output.abstained
    ? []
    : output.citations.flatMap(({ ref, quote }) => {
        const receipt = ledger.get(ref);
        return receipt === undefined ? [] : [{ receipt, quote }];
      });
  const remembered = cited.flatMap(({ receipt, quote }) =>
    receipt.type === 'calendar' || receipt.type === 'live' ? [] : [{ receipt, quote }],
  );
  // Read live moments ago, in this run: what the tool returned is all there is to check.
  const readLive = cited.filter(
    ({ receipt, quote }) =>
      (receipt.type === 'calendar' || receipt.type === 'live') && receipt.text.includes(quote),
  ).length;
  const citations = remembered.length === 0 ? [] : await cite(remembered);
  const proposed = output.abstained ? 0 : output.citations.length;
  const rejected = Math.max(0, proposed - citations.length - readLive);
  if (citations.length === 0 && readLive === 0) {
    return { answer: abstention(ledger, where.shared), abstained: true, citations: [], rejected };
  }
  return { answer: output.answer, abstained: false, citations, rejected };
}

/**
 * "Not decided" only when the run found an open question on it, and only to the asker
 * alone: where others read along, the answer may exist but be theirs not to see, and
 * "nobody has decided" would then be false.
 */
const abstention = (ledger: Ledger, shared: boolean) =>
  !shared &&
  ledger.all().some((receipt) => receipt.type === 'record' && receipt.recordKind === 'question')
    ? NOT_DECIDED
    : NOTHING_YET;
