import type { Receipt } from '@eara/core';

/**
 * Everything the run's tools returned that an answer may cite. The model sees short
 * refs (m1, m2, ...) instead of ids: cheaper to read, and a ref it never saw can't
 * point at anything. The same record found twice keeps its first ref.
 */
export interface Ledger {
  add(receipts: readonly Receipt[]): { ref: string; receipt: Receipt }[];
  get(ref: string): Receipt | undefined;
  all(): Receipt[];
}

export function createLedger(): Ledger {
  const byRef = new Map<string, Receipt>();
  const refById = new Map<string, string>();
  return {
    add: (receipts) =>
      receipts.map((receipt) => {
        const known = refById.get(receipt.id);
        if (known !== undefined) return { ref: known, receipt };
        const ref = `m${byRef.size + 1}`;
        byRef.set(ref, receipt);
        refById.set(receipt.id, ref);
        return { ref, receipt };
      }),
    get: (ref) => byRef.get(ref),
    all: () => [...byRef.values()],
  };
}
