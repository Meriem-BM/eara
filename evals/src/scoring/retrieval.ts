// Ranking metrics over what the answer model was shown, decided in code. A record is
// relevant when it expresses one of the question's evidence labels; which records those
// are was judged once per ingest, so these numbers don't move with a judge's mood.

/** One evidence label and where memory stored it; empty ids = extraction missed it. */
export interface Evidence {
  label: string;
  recordIds: readonly string[];
  /** The episodes those records were extracted from. */
  episodeIds: readonly string[];
}

export const KS = [1, 3, 5, 10] as const;
export type K = (typeof KS)[number];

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

/** null when the question names no evidence (it must abstain, or nothing is expected). */
export function retrievalScores(
  shown: ReadonlyArray<{ id: string; type: string }>,
  evidence: readonly Evidence[],
): RetrievalScores | null {
  if (evidence.length === 0) return null;
  // Memory shows its ranked records first, in rank order, then graph neighbours.
  const ranked = shown.filter((item) => item.type === 'record').map((item) => item.id);
  const relevant = new Set(evidence.flatMap((label) => label.recordIds));
  const covered = (ids: readonly string[]) =>
    evidence.filter((label) => label.recordIds.some((id) => ids.includes(id))).length /
    evidence.length;
  const perK = (score: (first: string[]) => number): Record<K, number> => ({
    1: score(ranked.slice(0, 1)),
    3: score(ranked.slice(0, 3)),
    5: score(ranked.slice(0, 5)),
    10: score(ranked.slice(0, 10)),
  });

  const firstRelevant = ranked.findIndex((id) => relevant.has(id));
  const shownEpisodes = shown.filter((item) => item.type === 'episode').map((item) => item.id);
  const inContext =
    evidence.filter(
      (label) =>
        label.recordIds.some((id) => ranked.includes(id)) ||
        label.episodeIds.some((id) => shownEpisodes.includes(id)),
    ).length / evidence.length;

  return {
    hit: perK((first) => (first.some((id) => relevant.has(id)) ? 1 : 0)),
    recall: perK(covered),
    precision: perK((first) =>
      first.length === 0 ? 0 : first.filter((id) => relevant.has(id)).length / first.length,
    ),
    reciprocalRank: firstRelevant === -1 ? 0 : 1 / (firstRelevant + 1),
    inContext,
  };
}
