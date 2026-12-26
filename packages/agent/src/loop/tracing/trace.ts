import type { AgentStepLog, StepOutput, ToolCall, TracedStep } from '@eara/core';

// Keeps what a run did, one step at a time.

/** Recorded for a change that is waiting for a yes. */
export const PROPOSED_OUTPUT = 'proposed';

/** Everything one run did and spent, step by step. */
export interface Trace {
  steps: TracedStep[];
  modelSteps: number;
  inputTokens: number;
  outputTokens: number;
  /** Null when we don't know a price yet. */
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
  step: { at: Date; latencyMs: number; contextTokens: number; shortened: number },
): void {
  trace.modelSteps += 1;
  trace.inputTokens += output.inputTokens;
  trace.outputTokens += output.outputTokens;
  if (output.costUsd !== null) trace.costUsd = (trace.costUsd ?? 0) + output.costUsd;
  trace.steps.push({
    kind: 'model',
    startedAt: step.at,
    latencyMs: step.latencyMs,
    contextTokens: step.contextTokens,
    shortened: step.shortened,
    inputTokens: output.inputTokens,
    cachedInputTokens: output.cachedInputTokens,
    outputTokens: output.outputTokens,
    costUsd: output.costUsd,
    calls: output.toolCalls.map((call) => ({ name: call.name, input: call.input })),
  });
}

export interface ToolStepResult {
  /** What the model read, or null when we must not keep it. */
  output: string | null;
  found: number;
  receiptIds: readonly string[];
  errorCode: string | null;
  startedAt: Date;
  latencyMs: number;
  cached: boolean;
  retries: number;
}

export function recordToolStep(trace: Trace, call: ToolCall, result: ToolStepResult): void {
  trace.steps.push({ kind: 'tool', tool: call.name, input: call.input, ...result });
}

/** Records a move between two states, and why it happened. */
export function recordTransition(
  trace: Trace,
  { from, to, reason, at }: { from: string; to: string; reason: string; at: Date },
): void {
  trace.steps.push({ kind: 'state', startedAt: at, latencyMs: 0, from, to, reason });
}

/** The steps as we log them. What tools returned is kept as ids only. */
export const stepLogs = (steps: readonly TracedStep[]): AgentStepLog[] => steps.map(stepLog);

function stepLog(step: TracedStep, index: number): AgentStepLog {
  const log: AgentStepLog = {
    index,
    kind: step.kind,
    tool: null,
    input: null,
    receiptIds: [],
    errorCode: null,
    inputTokens: 0,
    outputTokens: 0,
    latencyMs: step.latencyMs,
  };
  switch (step.kind) {
    case 'model':
      return { ...log, inputTokens: step.inputTokens, outputTokens: step.outputTokens };
    case 'tool': {
      const { tool, input, receiptIds, errorCode } = step;
      return { ...log, tool, input, receiptIds, errorCode };
    }
    case 'state': {
      const { from, to, reason } = step;
      return { ...log, input: { from, to, reason } };
    }
  }
}
