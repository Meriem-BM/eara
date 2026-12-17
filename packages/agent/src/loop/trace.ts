import type { AgentStepLog, StepOutput, ToolCall } from '@eara/core';

/** What one run spent, step by step: written to the log when the run ends. */
export interface Trace {
  steps: AgentStepLog[];
  modelSteps: number;
  inputTokens: number;
  outputTokens: number;
  /** Null until a step's price is known. */
  costUsd: number | null;
}

export const createTrace = (): Trace => ({
  steps: [],
  modelSteps: 0,
  inputTokens: 0,
  outputTokens: 0,
  costUsd: null,
});

export function recordModelStep(
  trace: Trace,
  output: Omit<StepOutput, 'toolCalls'>,
  latencyMs: number,
): void {
  trace.modelSteps += 1;
  trace.inputTokens += output.inputTokens;
  trace.outputTokens += output.outputTokens;
  if (output.costUsd !== null) trace.costUsd = (trace.costUsd ?? 0) + output.costUsd;
  trace.steps.push({
    index: trace.steps.length,
    kind: 'model',
    tool: null,
    input: null,
    receiptIds: [],
    errorCode: null,
    inputTokens: output.inputTokens,
    outputTokens: output.outputTokens,
    latencyMs,
  });
}

export function recordToolStep(
  trace: Trace,
  call: ToolCall,
  receiptIds: readonly string[],
  errorCode: string | null,
  latencyMs: number,
): void {
  trace.steps.push({
    index: trace.steps.length,
    kind: 'tool',
    tool: call.name,
    input: call.input,
    receiptIds,
    errorCode,
    inputTokens: 0,
    outputTokens: 0,
    latencyMs,
  });
}
