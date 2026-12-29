import type { Citation, MemoryCitation, Receipt } from '@eara/core';
import type { CitableItem } from '../../tools/types/citable.ts';

/** Asks memory to confirm quotes, using the asker's own access. Returns the ones that pass. */
export type Cite = (cited: { receipt: Receipt; quote: string }[]) => Promise<MemoryCitation[]>;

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

export interface Evidence {
  /** The same item always keeps its first ref. */
  add(items: readonly CitableItem[]): { ref: string; receipt: CitableItem }[];
  get(ref: string): CitableItem | undefined;
  all(): CitableItem[];
  /** In ref order, for saving. What we never keep is left out, but their numbers stay taken. */
  entries(): EvidenceItem[];
}

export interface EvidenceItem {
  ref: string;
  item: CitableItem | null;
}

/** A fact in the answer, and whether a valid citation supports it. */
export interface Claim {
  claim: string;
  supported: boolean;
}
