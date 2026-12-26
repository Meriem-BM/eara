import type { AgentRequest, Person } from '@eara/core';
import { NOTHING_SPENT } from '@eara/runtime';
import { createEvidence } from '../answer/evidence.ts';
import type { AgentDeps } from '../deps.ts';
import type { RunState } from '../state/types.ts';
import { firstMessage, whereOf } from '../steps/messages.ts';
import { createTrace } from '../tracing/trace.ts';
import { assistantOf } from './context.ts';

// Starts a new run.

/** How far back we look for the asker's earlier questions, and how many we include. */
const FOLLOW_UP_WINDOW_MS = 24 * 60 * 60_000;
const FOLLOW_UP_TURNS = 6;

/** Logs a new run and returns its state, unless the asker has reached a limit. */
export async function startRun(
  deps: AgentDeps,
  request: AgentRequest,
  asker: Person,
): Promise<RunState> {
  const { scope, channelRef, question } = request;
  await deps.mayAsk?.(scope);

  const startedAt = deps.clock.now();
  const earlierTurns = await deps.log.recentTurns(scope, {
    since: new Date(startedAt.getTime() - FOLLOW_UP_WINDOW_MS),
    limit: FOLLOW_UP_TURNS,
  });

  const runId = deps.ids.uuid();
  await deps.log.startRun(scope, {
    id: runId,
    surface: request.surface,
    origin: request.origin,
    channelRef,
    question,
    model: deps.model.version,
    createdAt: startedAt,
    requestKey: request.requestKey ?? null,
  });

  const content = firstMessage({
    assistant: assistantOf(request),
    asker,
    now: startedAt,
    asOf: request.asOf,
    where: whereOf(request),
    recentMessages: request.recentMessages ?? [],
    earlierTurns,
    channelRef,
    message: question,
  });
  return newState(runId, startedAt, content);
}

const newState = (runId: string, startedAt: Date, content: string): RunState => ({
  runId,
  startedAt,
  machine: { phase: 'intake' },
  messages: [{ role: 'user', content }],
  evidence: createEvidence(),
  trace: createTrace(),
  spent: { ...NOTHING_SPENT },
  unkeptCalls: new Set(),
  goal: null,
  progress: { stepsWithoutProgress: 0, stalls: 0, tried: [], noted: false },
  repairs: 0,
  clarifications: 0,
  pending: null,
  fallback: null,
  checks: { removed: [], hidden: 0, flagged: 0, unchecked: 0 },
  calendarReads: [],
});
