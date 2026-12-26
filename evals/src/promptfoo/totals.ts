import type { CaseResult } from './run-case.ts';

/**
 * What a case took over all its turns. A run that waited for a yes carries on in a later turn
 * with its cost so far, so each run is counted once, by its last turn. Null when a price is
 * unknown.
 */
export function totalsOf(result: CaseResult): { latencyMs: number; costUsd: number | null } {
  const turns = [result, ...result.followUps];
  const costs = new Map(
    turns.map(({ trace }, index) => [trace?.runId ?? `turn ${index}`, trace?.costUsd ?? null]),
  );
  return {
    latencyMs: turns.reduce((sum, turn) => sum + turn.latencyMs, 0),
    costUsd: [...costs.values()].reduce(
      (sum, cost) => (sum === null || cost === null ? null : sum + cost),
      0,
    ),
  };
}
