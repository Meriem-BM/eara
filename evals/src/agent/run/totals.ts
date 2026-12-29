import type { CaseResult, LoopCounts } from '../types/result.ts';

/** One trace per run. A run that waited for an answer goes on in a later turn, which has it all. */
function lastTraces(result: CaseResult): CaseResult['trace'][] {
  const turns = [result, ...result.followUps];
  const byRun = new Map(turns.map(({ trace }, index) => [trace?.runId ?? `turn ${index}`, trace]));
  return [...byRun.values()];
}

/** What a case took over all its turns. The cost is null when a price is unknown. */
export function totalsOf(result: CaseResult): { latencyMs: number; costUsd: number | null } {
  const turns = [result, ...result.followUps];
  return {
    latencyMs: turns.reduce((sum, turn) => sum + turn.latencyMs, 0),
    costUsd: lastTraces(result).reduce<number | null>((sum, trace) => {
      const cost = trace?.costUsd ?? null;
      return sum === null || cost === null ? null : sum + cost;
    }, 0),
  };
}

export function loopCountsOf(result: CaseResult): LoopCounts {
  const runs = lastTraces(result).flatMap((trace) => (trace === null ? [] : [trace.metrics]));
  const total = (count: (metrics: (typeof runs)[number]) => number) =>
    runs.reduce((sum, metrics) => sum + count(metrics), 0);
  return {
    modelSteps: total(({ modelSteps }) => modelSteps),
    lookups: total(({ lookups }) => lookups),
    wastedCalls: total(({ repeatedLookups, refusedCalls }) => repeatedLookups + refusedCalls),
  };
}
