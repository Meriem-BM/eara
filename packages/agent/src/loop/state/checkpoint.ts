import type { AgentCheckpoint, ChatMessage, ToolResult, TracedStep } from '@eara/core';
import { restoreEvidence } from '../answer/evidence.ts';
import { CHECKPOINT_VERSION, SavedState } from './schema.ts';
import type { RunState } from './types.ts';

// Saves a run's state and restores it, so the run can continue later. Calendar content is
// never saved.

const KEPT_FOR_MS = 24 * 60 * 60_000;

const CALENDAR_NOT_KEPT =
  '{"note":"A calendar was read here. It is not kept; read it again if you need it."}';

export function toCheckpoint(state: RunState, now: Date): AgentCheckpoint {
  return {
    version: CHECKPOINT_VERSION,
    expiresAt: new Date(now.getTime() + KEPT_FOR_MS),
    // List every field by hand, so a new one is never saved by accident.
    state: {
      version: CHECKPOINT_VERSION,
      startedAt: state.startedAt.toISOString(),
      machine: state.machine,
      messages: withoutCalendar(state.messages, state.unkeptCalls),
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
    },
  };
}

/** Returns null when the state is from another version or can't be read. */
export function fromCheckpoint(runId: string, state: unknown): RunState | null {
  const parsed = SavedState.safeParse(state);
  if (!parsed.success) return null;
  const { version: _, ledger, ...saved } = parsed.data;
  return {
    ...saved,
    runId,
    evidence: restoreEvidence(ledger),
    // Calendar content was never saved, so there is none to track.
    unkeptCalls: new Set(),
    calendarReads: [],
  };
}

/** Replaces each calendar result with a note, and drops its short version too. */
function withoutCalendar(
  messages: readonly ChatMessage[],
  calendarCalls: ReadonlySet<string>,
): ChatMessage[] {
  const cleaned = (result: ToolResult): ToolResult => {
    if (!calendarCalls.has(result.callId)) return result;
    const { brief: _, ...rest } = result;
    return { ...rest, output: CALENDAR_NOT_KEPT };
  };
  return messages.map((message) =>
    message.role === 'tool' ? { ...message, results: message.results.map(cleaned) } : message,
  );
}

const savedStep = (step: TracedStep) => ({ ...step, startedAt: step.startedAt.toISOString() });
