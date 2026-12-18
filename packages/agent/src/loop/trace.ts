import type { AgentStepLog, StepOutput, ToolCall, TracedStep } from '@eara/core';

/** What one run did and spent, step by step: logged and handed to telemetry when it ends. */
export interface Trace {
  steps: TracedStep[];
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
  output: StepOutput,
  startedAt: Date,
  latencyMs: number,
): void {
  trace.modelSteps += 1;
  trace.inputTokens += output.inputTokens;
  trace.outputTokens += output.outputTokens;
  if (output.costUsd !== null) trace.costUsd = (trace.costUsd ?? 0) + output.costUsd;
  trace.steps.push({
    kind: 'model',
    startedAt,
    latencyMs,
    inputTokens: output.inputTokens,
    outputTokens: output.outputTokens,
    costUsd: output.costUsd,
    calls: output.toolCalls.map((call) => ({ name: call.name, input: call.input })),
  });
}

export interface ToolStepResult {
  /** What the model read back; null when it must not be kept. */
  output: string | null;
  found: number;
  receiptIds: readonly string[];
  errorCode: string | null;
  startedAt: Date;
  latencyMs: number;
}

export function recordToolStep(trace: Trace, call: ToolCall, result: ToolStepResult): void {
  trace.steps.push({ kind: 'tool', tool: call.name, input: call.input, ...result });
}

/** The run log's view: what each tool returned as ids only. */
export const stepLogs = (trace: Trace): AgentStepLog[] =>
  trace.steps.map((step, index) =>
    step.kind === 'model'
      ? {
          index,
          kind: 'model',
          tool: null,
          input: null,
          receiptIds: [],
          errorCode: null,
          inputTokens: step.inputTokens,
          outputTokens: step.outputTokens,
          latencyMs: step.latencyMs,
        }
      : {
          index,
          kind: 'tool',
          tool: step.tool,
          input: step.input,
          receiptIds: step.receiptIds,
          errorCode: step.errorCode,
          inputTokens: 0,
          outputTokens: 0,
          latencyMs: step.latencyMs,
        },
  );
