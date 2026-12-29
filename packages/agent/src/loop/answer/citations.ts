import type { Citation, MemoryCitation, WebCitation } from '@eara/core';
import { isFromMemory } from '../../tools/citable.ts';
import type { AnswerInput } from '../../tools/run/finish.ts';
import type { CitableItem } from '../../tools/types/citable.ts';
import type { Wording } from '../../wording/wording.ts';
import type { CheckedReply, Cite, Claim, Evidence } from '../types/answer.ts';

// Checks that an answer is backed by something this run really found.

/** A citation the model gave, with the item it points at. */
type Cited = AnswerInput['citations'][number] & { item: CitableItem | undefined };

/**
 * Checks every citation the model gave. Only memory and web pages are shown as sources. With
 * nothing valid left, the answer becomes "I don't know".
 */
export async function checkCitations(
  evidence: Evidence,
  output: AnswerInput,
  cite: Cite,
  wording: Wording['reply'],
): Promise<CheckedReply> {
  // Never "nobody has decided": someone may have, where the asker couldn't hear it.
  const unknown = { answer: wording.nothingYet, abstained: true, citations: [] };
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
