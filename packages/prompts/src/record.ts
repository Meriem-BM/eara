import { costUsd } from './prices.ts';
import type { CallLogger, CallUsage } from './types/calls.ts';
import type { PriceTable } from './types/prices.ts';

/** Logs the call and returns its cost, when the model's price is known. */
export function recordCall(
  log: CallLogger,
  prices: PriceTable,
  call: CallUsage,
): number | undefined {
  const cost = costUsd(prices, call.model, {
    input: call.inputTokens,
    cachedInput: call.cachedInputTokens,
    output: call.outputTokens,
  });
  log({
    task: call.task,
    model: call.model,
    inputTokens: call.inputTokens,
    cachedInputTokens: call.cachedInputTokens,
    outputTokens: call.outputTokens,
    latencyMs: Math.round(performance.now() - call.startedAt),
    ...(cost === undefined ? {} : { costUsd: cost }),
  });
  return cost;
}
