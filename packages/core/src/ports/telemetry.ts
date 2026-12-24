import type { StopReason } from '@eara/runtime';
import type { AgentOrigin, AgentOutcome, AgentSurface } from '../contracts/agent.ts';

// Where runs and model calls are watched from outside the app: timings, tokens and
// costs always. Their words only where the adapter is set to keep them.

/** One model step: what it cost, and the tools it chose to call. */
export interface TracedModelStep {
  kind: 'model';
  startedAt: Date;
  latencyMs: number;
  inputTokens: number;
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

/** How a run ended: `abstain` is an answer that stated nothing found. */
export type RunFinish =
  | 'answer'
  | 'abstain'
  | 'reply'
  | 'introduce'
  | 'no_reply'
  | 'out_of_budget'
  /** It asked what they meant, and waits for the answer. */
  | 'clarify'
  /** It proposed a change, and waits for the asker's yes. */
  | 'approve'
  /** The asker said no to the change it proposed. */
  | 'declined'
  /** It couldn't go on, and told the asker to try again. */
  | 'escalate'
  | 'failed';

/** What the model said it would do, in its first step. */
export interface AgentPlan {
  goal: string;
  /** The finishing tool it expects to end with. */
  finish: 'answer' | 'reply' | 'introduce' | 'no_reply';
  /** The lookups it expects to make, in order. */
  steps: readonly { tool: string; why: string }[];
}

/** How a run went, decided in code from its steps: no words, so they're kept everywhere. */
export interface RunMetrics {
  planned: boolean;
  /** Plans after the first. */
  replans: number;
  /** Share of the planned lookups it made. Null without a plan or with none planned. */
  planAdherence: number | null;
  /** Lookups of a tool the plan didn't name. */
  unplannedLookups: number;
  /** It ended the way it planned (an abstention is an `answer`). Null without a plan. */
  finishedAsPlanned: boolean | null;
  modelSteps: number;
  lookups: number;
  /** Lookups that worked and found nothing. */
  emptyLookups: number;
  /** The same tool with the same input, again. */
  repeatedLookups: number;
  /** Calls the loop refused: an unknown tool, bad input, not offered, too many in a step. */
  refusedCalls: number;
  /** Calls a tool turned down (a ref it never returned, a record out of reach). */
  toolErrors: number;
  lookupMs: number;
  /** Citations the model gave that didn't check out against what this run read. */
  citationsDropped: number;
  /** Parts of the request the first plan named. */
  parts: number;
  /** Parts the final answer said it couldn't do. */
  partsBlocked: number;
  /** Answers sent back to be fixed. */
  repairs: number;
  /** Times it was told it had stopped finding anything new. */
  stalls: number;
  /** Lookups served from the run's cache, not run again. */
  cachedLookups: number;
  /** Reads tried again after a passing outage. */
  retries: number;
  /** It stopped and told the asker to try again. */
  escalated: boolean;
  /** It asked the asker what they meant. */
  clarified: boolean;
  /** It put a change to the asker, and waited for their yes. */
  approvalAsked: boolean;
  /** Changes it made outside Eara (a meeting booked). */
  actionsApplied: number;
  /** The most the model read at one step, estimated in tokens. */
  peakContextTokens: number;
  /** Tool results shortened to fit, over every step. */
  shortenedResults: number;
  /** Secrets taken out of what came in: the asker's messages and what tools returned. */
  secretsRemoved: number;
  /** Items that read like an instruction to the assistant. */
  inputsFlagged: number;
  /** Items the instruction check couldn't read: down, or no time left. */
  inputsUnchecked: number;
  /** The first limit that left it only finishing. Null when it ended by itself. */
  stoppedBy: StopReason | null;
  /** The last check changed the reply before it went out. */
  outputChanged: boolean;
}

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
