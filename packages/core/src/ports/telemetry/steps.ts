// Each step of a run, as it is traced.

/** One model step: what it cost, and the tools it chose to call. */
export interface TracedModelStep {
  kind: 'model';
  startedAt: Date;
  latencyMs: number;
  /** All of them, the cached ones too. */
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  /** Null when the model's price is unknown. */
  costUsd: number | null;
  calls: readonly { name: string; input: unknown }[];
  /** What the model read this step, estimated in tokens, after fitting. */
  contextTokens: number;
  /** Tool results shortened to fit. */
  shortened: number;
}

/** One tool call, refused ones included. */
export interface TracedToolStep {
  kind: 'tool';
  startedAt: Date;
  latencyMs: number;
  tool: string;
  input: unknown;
  /** What the model read back. Null when it showed a calendar, which is never kept. */
  output: string | null;
  /** How many items it returned, calendar ones included. */
  found: number;
  receiptIds: readonly string[];
  errorCode: string | null;
  /** Served from the run's own cache: the same read was made earlier in the run. */
  cached: boolean;
  /** Times it was tried again after a passing outage. */
  retries: number;
}

/** A move from one state of the run to the next, and why: no words, so kept everywhere. */
export interface TracedStateStep {
  kind: 'state';
  startedAt: Date;
  latencyMs: number;
  from: string;
  to: string;
  reason: string;
}

export type TracedStep = TracedModelStep | TracedToolStep | TracedStateStep;
