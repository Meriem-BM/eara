import type { ChatMessage, ToolCall } from '@eara/core';
import type { SensitiveKind } from '@eara/memory';
import type { Ledger } from '../answer/ledger.ts';
import type { Goal } from '../evaluate/goal.ts';
import type { Finish, MachineState } from '../machine.ts';
import type { Trace } from '../record/trace.ts';
import type { Spent } from './budget.ts';

/** Everything a run is, between two states: what is saved, and restored to resume it. */
export interface RunState {
  runId: string;
  startedAt: Date;
  machine: MachineState;
  messages: ChatMessage[];
  ledger: Ledger;
  trace: Trace;
  spent: Spent;
  /** Tool calls whose results came from a calendar: their output is never saved. */
  unkeptCalls: Set<string>;
  /** What was asked, once a plan said so. */
  goal: Goal | null;
  progress: Progress;
  /** Answers sent back to be fixed: at most one. */
  repairs: number;
  /** Questions asked of the asker: at most one. */
  clarifications: number;
  /** The change waiting for the asker's yes, and the call its result answers. */
  pending: { operationId: string; callId: string; tool: string } | null;
  /**
   * The answer sent back, kept: when the run can't take the step to fix it (out of
   * budget, out of time, stuck), it goes out as it stood, partial.
   */
  fallback: Finish | null;
  checks: RunChecks;
  /** What calendar reads returned (not bookings): a group reply mustn't repeat it. Never saved. */
  calendarReads: string[];
}

/** What the checks on what came in found: kinds and counts, never the text. */
export interface RunChecks {
  /** Secrets taken out of the asker's own message, until the reply has told them. */
  removed: SensitiveKind[];
  /** Every secret taken out of what came in: their message, others', what tools returned. */
  hidden: number;
  /** Items that read like an instruction: while any is in the run, every change asks first. */
  flagged: number;
}

export interface Progress {
  /** Steps in a row that found nothing new and changed nothing. */
  stepsWithoutProgress: number;
  /** Times the run was told it had stalled. */
  stalls: number;
  /** The calls of those steps, named in that note. */
  tried: ToolCall[];
  /** The model was told about this stall already: once is enough. */
  noted: boolean;
}

export const NO_PROGRESS_YET: Progress = {
  stepsWithoutProgress: 0,
  stalls: 0,
  tried: [],
  noted: false,
};
