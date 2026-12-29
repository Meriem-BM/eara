import type { AgentRunTrace, CalendarDay, RunFinish, TracedStep } from '@eara/core';

/** One case's run, as the checks see it. */
export interface CaseRun {
  /** What the model wrote: the reply before the channel adds its sources. */
  text: string;
  finish: RunFinish;
  steps: readonly TracedStep[];
  /** It made its plan in an earlier turn, then waited for a yes or an answer. */
  plannedBefore: boolean;
  /** The mock tools that really ran, even when they then broke. */
  reached: readonly string[];
  /** Of the words that should be gone from memory, the ones still there. */
  leftInMemory: readonly string[];
}

/** The same run, with what the judges and the report need too. */
export interface CaseResult extends CaseRun {
  /** What the channel would have sent: the reply with its sources, in its format. */
  sent: string;
  trace: AgentRunTrace | null;
  latencyMs: number;
  /** What the mock calendar returned, which the trace leaves out. */
  calendarReads: readonly CalendarDay[];
  /** The case's later turns, in order. */
  followUps: CaseResult[];
}

/** What a run took, over all its turns. */
export interface LoopCounts {
  modelSteps: number;
  lookups: number;
  /** Lookups made twice, and calls the loop refused. */
  wastedCalls: number;
}
