import { isSaid, isUnkept } from '../../tools/citable.ts';
import type { CitableItem } from '../../tools/types/citable.ts';
import type { Evidence, EvidenceItem } from '../types/answer.ts';

// The numbered list of everything this run found. The model sees short refs like m1 and m2
// instead of ids, so it can't cite something it never saw.

export const createEvidence = (): Evidence => restoreEvidence([]);

/** Restores a saved evidence. Empty refs stay taken, so numbering continues correctly. */
export function restoreEvidence(saved: readonly EvidenceItem[]): Evidence {
  const entries: EvidenceItem[] = [];
  const itemByRef = new Map<string, CitableItem>();
  const refByKey = new Map<string, string>();

  const store = (ref: string, item: CitableItem | null) => {
    entries.push({ ref, item: item === null || isUnkept(item) ? null : item });
    if (item === null) return;
    itemByRef.set(ref, item);
    refByKey.set(keyOf(item), ref);
  };

  const refFor = (item: CitableItem): string => {
    const known = refByKey.get(keyOf(item));
    if (known !== undefined) return known;
    const ref = nextRef(entries, isSaid(item) ? 's' : 'm');
    store(ref, item);
    return ref;
  };

  for (const { ref, item } of saved) store(ref, item);

  return {
    add: (items) => items.map((item) => ({ ref: refFor(item), receipt: item })),
    get: (ref) => itemByRef.get(ref),
    all: () => [...itemByRef.values()],
    entries: () => [...entries],
  };
}

/** What was said in the chat is numbered apart, as s1 and s2. */
const nextRef = (entries: readonly EvidenceItem[], prefix: 'm' | 's'): string =>
  `${prefix}${entries.filter(({ ref }) => ref.startsWith(prefix)).length + 1}`;

/**
 * What makes two items the same. A live item gets a new ref when its text changes, and so do a
 * web page and something on GitHub, because a search shows only part of them.
 */
const keyOf = ({ type, id, text }: CitableItem): string =>
  type === 'live' || type === 'web' || type === 'github'
    ? `${type}:${id}:${text}`
    : `${type}:${id}`;
