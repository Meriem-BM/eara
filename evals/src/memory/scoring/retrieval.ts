import type { K } from '../constants/ranking.ts';
import type { Evidence, QuestionRun } from '../types/question.ts';
import type { RetrievalScores } from '../types/retrieval.ts';

// How well search ranked what the agent was shown. A record is relevant when it holds one of the
// question's evidence labels.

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

/** Ranking scores for a question that names evidence, when this run has an evidence map. */
export const scoresOf = ({ shown, evidence }: QuestionRun): RetrievalScores | null =>
  evidence === null ? null : retrievalScores(shown, evidence);
