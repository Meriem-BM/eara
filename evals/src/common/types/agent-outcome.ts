import type { RunFinish, RunMetrics } from '@eara/core';

/** An agent run, without its words: how it ended, where it started looking, its metrics. */
export interface AgentOutcome {
  finish: RunFinish;
  /** The lookups of its first step that looked anything up. */
  firstLookups: readonly string[];
  metrics: RunMetrics;
}
