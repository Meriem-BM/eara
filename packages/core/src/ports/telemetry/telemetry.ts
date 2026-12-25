import type { AgentOrigin, AgentOutcome, AgentSurface } from '../../contracts/agent.ts';
import type { AgentPlan, RunFinish, RunMetrics } from './metrics.ts';
import type { TracedStep } from './steps.ts';

// Where runs and model calls are watched from outside the app: timings, tokens and
// costs always. Their words only where the adapter is set to keep them.

/** A finished agent run, step by step. */
export interface AgentRunTrace {
  runId: string;
  workspaceId: string;
  personId: string;
  surface: AgentSurface;
  origin: AgentOrigin;
  channelRef: string | null;
  /** The chat model's version: prompt, its hash, model. */
  model: string;
  status: 'completed' | 'failed' | 'waiting_for_input' | 'waiting_for_approval';
  /** Null when it failed. */
  outcome: AgentOutcome | null;
  finish: RunFinish;
  /** The first plan. Null when it made none. */
  plan: AgentPlan | null;
  metrics: RunMetrics;
  startedAt: Date;
  finishedAt: Date;
  question: string;
  /** Null with no reply, or when the run read a calendar. */
  answer: string | null;
  citations: number;
  steps: readonly TracedStep[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

/** One model call outside an agent run: extracting, resolving, planning, judging. */
export interface ModelCallTrace {
  task: string;
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  latencyMs: number;
  costUsd?: number;
}

/** What the person a reply answered thought of it: a 👍 or a 👎 on the message. */
export interface ReplyFeedback {
  runId: string;
  helpful: boolean;
}

/** Recording never waits on the watcher and never fails the work it watches. */
export interface Telemetry {
  recordRun(run: AgentRunTrace): void;
  recordModelCall(call: ModelCallTrace): void;
  recordFeedback(feedback: ReplyFeedback): void;
}
