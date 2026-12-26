import type { AgentRunTrace, ReplyFeedback } from '@eara/core';
import { traceIdOf } from './traces.ts';

/** A number Langfuse keeps on a trace, charted and filtered by name. */
export interface Score {
  /** Given, a later score with the same id replaces it. */
  id?: string;
  traceId: string;
  name: string;
  /** BOOLEAN is 1 or 0. */
  value: number | string;
  dataType: 'NUMERIC' | 'BOOLEAN' | 'CATEGORICAL';
}

/** A run's metrics as scores on its trace: each charted over time, per channel, per model. */
export function scoresOf(run: AgentRunTrace): Score[] {
  const traceId = traceIdOf(run.runId);
  const { metrics } = run;
  const numbers: Record<string, number | null> = {
    cost_usd: run.costUsd,
    plan_adherence: metrics.planAdherence,
    replans: metrics.replans,
    unplanned_lookups: metrics.unplannedLookups,
    model_steps: metrics.modelSteps,
    lookups: metrics.lookups,
    empty_lookups: metrics.emptyLookups,
    repeated_lookups: metrics.repeatedLookups,
    refused_calls: metrics.refusedCalls,
    tool_errors: metrics.toolErrors,
    lookup_ms: metrics.lookupMs,
    citations_dropped: metrics.citationsDropped,
    parts: metrics.parts,
    parts_blocked: metrics.partsBlocked,
    repairs: metrics.repairs,
    stalls: metrics.stalls,
    cached_lookups: metrics.cachedLookups,
    retries: metrics.retries,
    actions_applied: metrics.actionsApplied,
    peak_context_tokens: metrics.peakContextTokens,
    shortened_results: metrics.shortenedResults,
    secrets_removed: metrics.secretsRemoved,
    inputs_flagged: metrics.inputsFlagged,
    inputs_unchecked: metrics.inputsUnchecked,
  };
  const flags: Record<string, boolean | null> = {
    planned: metrics.planned,
    finished_as_planned: metrics.finishedAsPlanned,
    escalated: metrics.escalated,
    clarified: metrics.clarified,
    approval_asked: metrics.approvalAsked,
    output_changed: metrics.outputChanged,
  };
  return [
    { traceId, name: 'finish', value: run.finish, dataType: 'CATEGORICAL' },
    // Sent for every run, so the share that was cut short can be charted.
    { traceId, name: 'stopped_by', value: metrics.stoppedBy ?? 'none', dataType: 'CATEGORICAL' },
    ...Object.entries(flags).flatMap(([name, flag]): Score[] =>
      flag === null ? [] : [{ traceId, name, value: flag ? 1 : 0, dataType: 'BOOLEAN' }],
    ),
    ...Object.entries(numbers).flatMap(([name, value]): Score[] =>
      value === null ? [] : [{ traceId, name, value, dataType: 'NUMERIC' }],
    ),
  ];
}

/** A 👍 or 👎 on a run's reply; a changed mind replaces it rather than adding a second. */
export function feedbackScore({ runId, helpful }: ReplyFeedback): Score {
  const traceId = traceIdOf(runId);
  return {
    id: `feedback-${traceId}`,
    traceId,
    name: 'user_feedback',
    value: helpful ? 1 : 0,
    dataType: 'BOOLEAN',
  };
}
