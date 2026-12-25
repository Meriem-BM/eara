// What models are asked, and what it costs.

/**
 * Adds up what models are asked, by day, task and model. Never waited for, and never fails
 * the call.
 */
export interface ModelUsage {
  recordModelCall(call: { task: string; model: string; costUsd?: number }): void;
  recordModelFailure(call: { task: string; model: string }): void;
}
