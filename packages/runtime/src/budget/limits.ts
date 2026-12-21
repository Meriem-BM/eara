/**
 * How far one run may go. The last of it is kept for finishing, so a run
 * always ends with an answer or "I don't know", never cut off.
 */
export interface Limits {
  maxSteps: number;
  timeMs: number;
  maxCallsPerStep: number;
  /** Across the whole run, however many steps they came in. */
  maxToolCalls: number;
  /** Input and output tokens together, across every step. */
  maxTokens: number;
  maxCostUsd: number;
  /** What the model reads at a step, estimated: older tool results are shortened to fit. */
  contextTokens: number;
  /** The most of one tool result the model is shown, in characters. */
  resultChars: number;
  /** The end of `timeMs` kept for the finishing step. */
  reserveMs: number;
  /** Steps in a row without progress before the run is told to change approach. */
  stallSteps: number;
  /** Reads tried again after a passing outage, across the whole run. */
  maxRetries: number;
}
