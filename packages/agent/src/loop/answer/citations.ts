import type { Citation, MemoryCitation, Receipt, WebCitation } from '@eara/core';
import { type CitableItem, isFromMemory } from '../../tools/citable.ts';
import type { AnswerInput } from '../../tools/run/finish.ts';
import type { Wording } from '../../wording/wording.ts';
import type { Evidence } from './evidence.ts';

// Checks that an answer is backed by something this run really found.

/** Asks memory to confirm quotes, using the asker's own access. Returns the ones that pass. */
export type Cite = (cited: { receipt: Receipt; quote: string }[]) => Promise<MemoryCitation[]>;

/** A fact in the answer, and whether a valid citation supports it. */
interface Claim {
  claim: string;
  supported: boolean;
}

export interface CheckedReply {
  answer: string;
  abstained: boolean;
  citations: Citation[];
  /**
   * Citations that failed the check. Calendar and live items that passed are not shown, but
   * they don't count here.
   */
  rejected: number;
  claims: Claim[];
}

/** A citation the model gave, with the item it points at. */
type Cited = AnswerInput['citations'][number] & { item: CitableItem | undefined };

/**
 * Checks every citation the model gave. Web pages are shown as sources, by their link. Calendar
 * and live items can support an answer, but are never shown. If nothing valid is left, the
 * answer becomes "I don't know".
 */
export async function checkCitations(
  evidence: Evidence,
  output: AnswerInput,
  cite: Cite,
  { shared, wording }: { shared: boolean; wording: Wording['reply'] },
): Promise<CheckedReply> {
  const unknown = { answer: abstention(evidence, shared, wording), abstained: true, citations: [] };
  if (output.abstained) return { ...unknown, rejected: 0, claims: [] };

  const cited = output.citations.map((citation) => ({
    ...citation,
    item: evidence.get(citation.ref),
  }));
  const remembered = cited.flatMap(({ item, quote }) =>
    isFromMemory(item) ? [{ receipt: item, quote }] : [],
  );
  const confirmed = remembered.length === 0 ? [] : await cite(remembered);
  const live = cited.filter(quotesLiveItem);

  const rejected = Math.max(0, cited.length - confirmed.length - live.length);
  const claims = claimsOf(cited, confirmed);
  if (confirmed.length === 0 && live.length === 0) return { ...unknown, rejected, claims };
  const citations: Citation[] = [...confirmed, ...live.flatMap(webCitation)];
  return { answer: output.answer, abstained: false, citations, rejected, claims };
}

const webCitation = ({ item, quote }: Cited): WebCitation[] =>
  item?.type === 'web' ? [{ type: 'web', url: item.id, quote }] : [];

/** We read these during this run, so we check the quote against what the tool returned. */
const quotesLiveItem = ({ item, quote }: Cited): boolean =>
  item !== undefined && !isFromMemory(item) && item.text.includes(quote);

/**
 * Lists the answer's claims in the order they were cited. One valid citation is enough to
 * support a claim. A citation without a claim counts as its own claim.
 */
function claimsOf(cited: readonly Cited[], confirmed: readonly MemoryCitation[]): Claim[] {
  const claims = new Map<string, boolean>();
  for (const citation of cited) {
    const { ref, quote, item } = citation;
    const claim = citation.claim ?? `${ref}: ${quote}`;
    const valid = isFromMemory(item)
      ? confirmed.some((each) => each.id === item.id && each.quote === quote)
      : quotesLiveItem(citation);
    claims.set(claim, valid || claims.get(claim) === true);
  }
  return [...claims].map(([claim, supported]) => ({ claim, supported }));
}

/**
 * We only say "nobody has decided" when the run found an open question and the asker is
 * alone. In a group, a decision may exist that some people there can't see.
 */
function abstention(evidence: Evidence, shared: boolean, wording: Wording['reply']): string {
  const openQuestion = evidence
    .all()
    .some((item) => item.type === 'record' && item.recordKind === 'question');
  return openQuestion && !shared ? wording.notDecided : wording.nothingYet;
}
