import type { CallLog } from '@eara/prompts';
import type { Usage } from '../types/scoring.ts';

// What a run used, and what it cost.

export function usageOf(calls: readonly CallLog[]): Usage {
  return calls.reduce<Usage>(
    (sum, call) => ({
      calls: sum.calls + 1,
      inputTokens: sum.inputTokens + call.inputTokens,
      cachedInputTokens: sum.cachedInputTokens + call.cachedInputTokens,
      outputTokens: sum.outputTokens + call.outputTokens,
      costUsd: sum.costUsd + (call.costUsd ?? 0),
    }),
    { calls: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, costUsd: 0 },
  );
}

/** Per model task (extract, resolve, answer, ...): where the money goes. */
export function usageByTask(calls: readonly CallLog[]): Record<string, Usage> {
  const tasks = [...new Set(calls.map((call) => call.task))];
  return Object.fromEntries(
    tasks.map((task) => [task, usageOf(calls.filter((call) => call.task === task))]),
  );
}
