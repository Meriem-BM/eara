import type { CitableItem } from '../../tools/citable.ts';

/**
 * Everything the run's tools returned that an answer may cite. The model sees short
 * refs (m1, m2, ...) instead of ids: cheaper to read, and a ref it never saw can't
 * point at anything. The same record found twice keeps its first ref. Something live (an
 * issue) can change during a run, so it keeps its ref only while what it says is the same.
 */
export interface Ledger {
  add(receipts: readonly CitableItem[]): { ref: string; receipt: CitableItem }[];
  get(ref: string): CitableItem | undefined;
  all(): CitableItem[];
  /** In ref order, for saving: a calendar item is never kept, so its ref stays taken by nothing. */
  entries(): LedgerEntry[];
}

export interface LedgerEntry {
  ref: string;
  item: CitableItem | null;
}

export const createLedger = (): Ledger => restoreLedger([]);

/** A ledger as it was saved: refs left empty stay taken, so numbering carries on. */
export function restoreLedger(saved: readonly LedgerEntry[]): Ledger {
  const byRef = new Map<string, CitableItem>();
  const refByItem = new Map<string, string>();
  const keyOf = (item: CitableItem) =>
    item.type === 'live' ? `live:${item.id}:${item.text}` : `${item.type}:${item.id}`;
  let taken = 0;
  const entries: LedgerEntry[] = [];
  const file = (ref: string, item: CitableItem | null) => {
    taken += 1;
    entries.push({ ref, item: item?.type === 'calendar' ? null : item });
    if (item === null) return;
    byRef.set(ref, item);
    refByItem.set(keyOf(item), ref);
  };
  for (const entry of saved) file(entry.ref, entry.item);
  return {
    add: (receipts) =>
      receipts.map((receipt) => {
        const known = refByItem.get(keyOf(receipt));
        if (known !== undefined) return { ref: known, receipt };
        const ref = `m${taken + 1}`;
        file(ref, receipt);
        return { ref, receipt };
      }),
    get: (ref) => byRef.get(ref),
    all: () => [...byRef.values()],
    entries: () => [...entries],
  };
}
