import type { RecordEdge } from '@eara/core';

/** The records whose currency decides whether these contradictions still stand. */
export function contradictionEnds(edges: readonly RecordEdge[]): string[] {
  return edges
    .filter((edge) => edge.kind === 'contradicts' && !edge.resolved)
    .flatMap((edge) => [edge.fromId, edge.toId]);
}

/**
 * A contradiction is settled once either side is no longer current for the asker:
 * one was replaced, so the disagreement is about a version that no longer stands.
 * Worked out per asker at read time, never stored: a change in a meeting the asker
 * wasn't in must not settle it for them, or the flag would hint at that change.
 */
export function settleContradictions(
  edges: readonly RecordEdge[],
  currentIds: ReadonlySet<string>,
): RecordEdge[] {
  return edges.map((edge) =>
    edge.kind === 'contradicts' &&
    !edge.resolved &&
    !(currentIds.has(edge.fromId) && currentIds.has(edge.toId))
      ? { ...edge, resolved: true }
      : edge,
  );
}
