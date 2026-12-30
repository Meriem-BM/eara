import type { AgentCheckpoint, ChatMessage, ToolResult, TracedStep } from '@eara/core';
import { restoreEvidence } from '../answer/evidence.ts';
import { AsksFirst, CHECKPOINT_VERSION, SavedState } from '../schemas/saved-state.ts';
import type { RunState } from '../types/state.ts';

// Saves a run's state and restores it, so the run can continue later. What was read
// from a calendar or GitHub is never saved.

const KEPT_FOR_MS = 24 * 60 * 60_000;

const NOT_KEPT =
  '{"note":"A calendar or GitHub was read here. It is not kept; read it again if you need it."}';

export function toCheckpoint(state: RunState, now: Date, asksFirst: boolean): AgentCheckpoint {
  return {
    ...labelled(now),
    // List every field by hand, so a new one is never saved by accident.
    state: {
      version: CHECKPOINT_VERSION,
      startedAt: state.startedAt.toISOString(),
      machine: state.machine,
      messages: withoutUnkept(state.messages, state.unkeptCalls),
      ledger: state.evidence.entries(),
      trace: { ...state.trace, steps: state.trace.steps.map(savedStep) },
      spent: state.spent,
      goal: state.goal,
      progress: state.progress,
      repairs: state.repairs,
      clarifications: state.clarifications,
      pending: state.pending,
      fallback: state.fallback,
      checks: state.checks,
      asksFirst,
    },
  };
}

/** For a run whose state may not be saved: a reply starts it over, and it still has to ask first. */
export const onlyAsksFirst = (now: Date): AgentCheckpoint => ({
  ...labelled(now),
  state: { asksFirst: true } satisfies AsksFirst,
});

/** Read by itself, so it is found even when the rest can't be used. */
export const asksFirstIn = (checkpoint: AgentCheckpoint | null): boolean =>
  AsksFirst.safeParse(checkpoint?.state).success;

const labelled = (now: Date) => ({
  version: CHECKPOINT_VERSION,
  expiresAt: new Date(now.getTime() + KEPT_FOR_MS),
});

/** Returns null when the state is from another version or can't be read. */
export function fromCheckpoint(runId: string, state: unknown): RunState | null {
  const parsed = SavedState.safeParse(state);
  if (!parsed.success) return null;
  const { version: _, ledger, ...saved } = parsed.data;
  return {
    ...saved,
    runId,
    evidence: restoreEvidence(ledger),
    // It was never saved, so there is none to track.
    unkeptCalls: new Set(),
    calendarReads: [],
  };
}

/** Replaces each result we don't keep with a note, and drops its short version too. */
function withoutUnkept(
  messages: readonly ChatMessage[],
  unkeptCalls: ReadonlySet<string>,
): ChatMessage[] {
  const cleaned = (result: ToolResult): ToolResult => {
    if (!unkeptCalls.has(result.callId)) return result;
    const { brief: _, ...rest } = result;
    return { ...rest, output: NOT_KEPT };
  };
  return messages.map((message) =>
    message.role === 'tool' ? { ...message, results: message.results.map(cleaned) } : message,
  );
}

const savedStep = (step: TracedStep) => ({ ...step, startedAt: step.startedAt.toISOString() });
