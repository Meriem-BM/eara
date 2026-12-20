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
  /** Each fact the answer states, and whether a citation that checks out supports it. */
  claims: { claim: string; supported: boolean }[];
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
  const claims = output.abstained ? [] : claimsOf(output, ledger, citations);
  if (citations.length === 0 && readLive === 0) {
    const answer = abstention(ledger, where.shared);
    return { answer, abstained: true, citations: [], rejected, claims };
  }
  return { answer: output.answer, abstained: false, citations, rejected, claims };
}

/**
 * The answer's claims, in the order first cited: a claim is supported when one of its
 * citations survived (memory confirmed it, or a calendar or live item read in this run
 * contains it). A citation that names no claim stands for one of its own.
 */
function claimsOf(
  output: AnswerInput,
  ledger: Ledger,
  confirmed: readonly Citation[],
): { claim: string; supported: boolean }[] {
  const claims = new Map<string, boolean>();
  for (const { ref, quote, claim } of output.citations) {
    const key = claim ?? `${ref}: ${quote}`;
    const receipt = ledger.get(ref);
    const survived =
      receipt !== undefined &&
      (receipt.type === 'calendar' || receipt.type === 'live'
        ? receipt.text.includes(quote)
        : confirmed.some((citation) => citation.id === receipt.id && citation.quote === quote));
    claims.set(key, (claims.get(key) ?? false) || survived);
  }
  return [...claims].map(([claim, supported]) => ({ claim, supported }));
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
