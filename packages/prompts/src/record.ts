import type { FailureReason } from './errors.ts';
import { costUsd, type PriceTable } from './prices.ts';

/** One line per model call: ids, counts and timings only, never prompt or output content. */
export interface CallLog {
  task: string;
  model: string;
  /** All input tokens, the cached ones included. */
  inputTokens: number;
  /** The part of the input served from the provider's prompt cache (cheaper). */
  cachedInputTokens: number;
  outputTokens: number;
  latencyMs: number;
  costUsd?: number;
}

export type CallLogger = (entry: CallLog) => void;

/** A call that failed, after its retries. */
export interface CallFailure {
  task: string;
  model: string;
  reason: FailureReason;
}

/** What one call used, as the SDK reports it, and when it started (`performance.now()`). */
export interface CallUsage {
  task: string;
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  startedAt: number;
}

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
