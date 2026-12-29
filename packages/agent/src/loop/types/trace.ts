import type { AgentLog, AgentRequest, Clock, Telemetry, TracedStep } from '@eara/core';
import type { Evidence } from './answer.ts';
import type { RunChecks } from './guardrails.ts';

export interface RunRecord {
  runId: string;
  started: Date;
  request: AgentRequest;
  trace: Trace;
  evidence: Evidence;
  checks: RunChecks;
  /** The run's tools that change something. */
  actions: ReadonlySet<string>;
  /** The run forgot something, so its words must not be kept. */
  forgot: boolean;
}

export interface RecordDeps {
  log: AgentLog;
  clock: Clock;
  model: { version: string };
  telemetry?: Pick<Telemetry, 'recordRun'>;
}

/** Everything one run did and spent, step by step. */
export interface Trace {
  steps: TracedStep[];
  modelSteps: number;
  inputTokens: number;
  outputTokens: number;
  /** Null when we don't know a price yet. */
  costUsd: number | null;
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
