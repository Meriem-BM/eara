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
}

export function createLedger(): Ledger {
  const byRef = new Map<string, CitableItem>();
  const refByItem = new Map<string, string>();
  return {
    add: (receipts) =>
      receipts.map((receipt) => {
        const key =
          receipt.type === 'live'
            ? `live:${receipt.id}:${receipt.text}`
            : `${receipt.type}:${receipt.id}`;
        const known = refByItem.get(key);
        if (known !== undefined) return { ref: known, receipt };
        const ref = `m${byRef.size + 1}`;
        byRef.set(ref, receipt);
        refByItem.set(key, ref);
        return { ref, receipt };
      }),
    get: (ref) => byRef.get(ref),
    all: () => [...byRef.values()],
  };
}
