import { costUsd, type PriceTable } from './prices.ts';

/** One line per model call: ids, counts and timings only, never prompt or output content. */
export interface ModelCallLog {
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

export type ModelCallLogger = (entry: ModelCallLog) => void;

/** Each model call goes to the log, and to the watcher when there is one. */
export const logModelCalls =
  (watcher: { recordModelCall(call: ModelCallLog): void } | null): ModelCallLogger =>
  (call) => {
    logModelCallToConsole(call);
    watcher?.recordModelCall(call);
  };

export const logModelCallToConsole: ModelCallLogger = (entry) => {
  console.log(JSON.stringify({ level: 'info', msg: 'model call', ...entry }));
};

export interface Telemetry {
  log: ModelCallLogger;
  prices: PriceTable;
}

/** Logs the call and returns its cost, when the model's price is known. */
export function recordCall(
  telemetry: Telemetry,
  call: {
    task: string;
    model: string;
    inputTokens: number;
    cachedInputTokens: number;
    outputTokens: number;
    startedAt: number;
  },
): number | undefined {
  const cost = costUsd(telemetry.prices, call.model, {
    input: call.inputTokens,
    cachedInput: call.cachedInputTokens,
    output: call.outputTokens,
  });
  telemetry.log({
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
