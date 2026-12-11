/** The usual RRF constant. Higher k flattens the difference between ranks. */
const RRF_K = 60;

/**
 * Reciprocal rank fusion: each list adds 1 / (k + rank) for every id in it, so an
 * id ranked well in several lists beats one ranked first in a single list. Ties
 * keep the order in which ids were first seen, so the result is deterministic.
 */
export function fuseRankings(lists: readonly (readonly string[])[], k = RRF_K): string[] {
  const scores = new Map<string, number>();
  for (const list of lists) {
    list.forEach((id, index) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + index + 1));
    });
  }
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
