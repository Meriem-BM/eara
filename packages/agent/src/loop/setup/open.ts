import type { AgentRequest } from '@eara/core';
import { createCallCache, createDeadline } from '@eara/runtime';
import { LIMITS } from '../../constants/limits.ts';
import type { AgentDeps } from '../deps.ts';
import { answerToQuestion, askerReply } from '../steps/messages.ts';
import type { Paused } from '../types/paused.ts';
import type { Run } from '../types/run.ts';
import type { RunState } from '../types/state.ts';
import { assistantOf, contextFor, toolsetOf } from './context.ts';
import { startRun } from './start.ts';

// Gets a run ready to go, either a new one or an earlier one that continues.

interface Opening {
  paused: Paused | null;
  /** The saved state to continue from, or null to start a new run. */
  resumed: RunState | null;
  /** The message as the asker just wrote it. */
  message: string;
}

export async function openRun(
  deps: AgentDeps,
  request: AgentRequest,
  { paused, resumed, message }: Opening,
): Promise<Run> {
  const asker = await deps.reader.member(request.scope);
  const state = resumed ?? (await startRun(deps, request, asker));
  // A yes that is sent again is settled from the change itself.
  if (resumed !== null && paused !== null && paused.kind !== 'approval' && request.requestKey) {
    await deps.log.continueWith(request.scope, resumed.runId, request.requestKey);
  }
  if (resumed !== null) continueFrom(state, paused, message);
  else if (paused !== null) startOver(state, paused, message);

  const limits = LIMITS[request.surface];
  const deadline = createDeadline(deps.clock, limits, request.signal);
  return {
    deps,
    request,
    assistant: assistantOf(request),
    limits,
    deadline,
    ctx: contextFor(deps, request, {
      asker,
      now: state.startedAt,
      words: paused === null ? [request.question] : [paused.question, message],
      resolve: (ref) => state.evidence.get(ref),
      found: () => state.evidence.all(),
      signal: deadline.signalFor(false),
    }),
    toolset: toolsetOf(deps, request),
    state,
    cache: createCallCache(),
    screened: new Map(),
    saving: request.requestKey !== undefined,
    resumed: resumed !== null,
  };
}

/** Continues from where the run paused. */
function continueFrom(state: RunState, paused: Paused | null, message: string): void {
  if (state.machine.phase === 'waiting') state.machine = state.machine.resumeAt;
  if (paused?.kind === 'answer') state.messages.push(...answerToQuestion(state.messages, message));
}

/** Nothing was saved, so a new run gets the original question and what the asker said since. */
function startOver(state: RunState, paused: Paused, message: string): void {
  if (paused.kind === 'try_again') return;
  // It already asked its one question, so now it has to answer.
  if (paused.kind === 'answer') state.clarifications = 1;
  state.messages.push(askerReply(message));
}
