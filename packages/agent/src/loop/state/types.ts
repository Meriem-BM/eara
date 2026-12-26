import type { ChatMessage, SensitiveKind, ToolCall } from '@eara/core';
import type { Spent } from '@eara/runtime';
import type { Evidence } from '../answer/evidence.ts';
import type { Goal } from '../evaluate/goal.ts';
import type { Finish, MachineState } from '../machine.ts';
import type { Trace } from '../tracing/trace.ts';

/** Everything we know about a run. This is what we save and restore. */
export interface RunState {
  runId: string;
  startedAt: Date;
  machine: MachineState;
  messages: ChatMessage[];
  evidence: Evidence;
  trace: Trace;
  spent: Spent;
  /** Calls that read a calendar or GitHub. Their results are never saved. */
  unkeptCalls: Set<string>;
  /** What was asked, once there is a plan. */
  goal: Goal | null;
  progress: Progress;
  /** How many times an answer was sent back to be fixed. At most once. */
  repairs: number;
  /** How many questions we asked the asker. At most one. */
  clarifications: number;
  /** The change waiting for the asker's yes. */
  pending: PendingChange | null;
  /**
   * The answer we sent back to be fixed. If there is no time or budget left to fix it, we send
   * this one.
   */
  fallback: Finish | null;
  checks: RunChecks;
  /** What the calendar showed. A group reply must not repeat it. Never saved. */
  calendarReads: string[];
}

/** The proposed change, and the tool call that will get its result. */
export interface PendingChange {
  operationId: string;
  callId: string;
  tool: string;
}

/** What the checks found, as kinds and numbers. Never the text itself. */
export interface RunChecks {
  /** Secrets removed from the asker's message that we haven't told them about yet. */
  removed: SensitiveKind[];
  /** All secrets removed, wherever they came from. */
  hidden: number;
  /** Items that look like an order. If there are any, every change needs a yes. */
  flagged: number;
  /** Items we couldn't check. They are treated like flagged ones. */
  unchecked: number;
}

export interface Progress {
  /** Steps in a row that found nothing new. */
  stepsWithoutProgress: number;
  /** How many times we told the model it was stuck. */
  stalls: number;
  /** What it tried during those steps. */
  tried: ToolCall[];
  /** True once we told the model it is stuck. */
  noted: boolean;
}
