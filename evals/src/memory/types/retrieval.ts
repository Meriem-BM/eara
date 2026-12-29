import type { K } from '../constants/ranking.ts';

export interface RetrievalScores {
  /** 1 when a relevant record is in the first K, else 0. */
  hit: Record<K, number>;
  /** Evidence labels covered by the first K records, out of all evidence labels. */
  recall: Record<K, number>;
  /** Relevant records in the first K, out of the records in the first K (0 when none). */
  precision: Record<K, number>;
  /** 1 / the 1-based position of the first relevant record, or 0. */
  reciprocalRank: number;
  /** Evidence labels with a record or a source episode anywhere in what was shown. */
  inContext: number;
}
