import type { AgentReply, AgentRequest, SavedRun } from '@eara/core';
import { LIMITS } from '../limits.ts';
import type { ToolContext } from '../tools/definition.ts';
import { decisionOf } from './actions/approval-words.ts';
import { answerLate, answerWithoutRun } from './actions/approve.ts';
import type { AgentDeps } from './deps.ts';
import { isTryAgain } from './recover/try-again.ts';
import { toolsetOf } from './start.ts';
import { CHECKPOINT_VERSION, fromCheckpoint } from './state/checkpoint.ts';
import { createDeadline } from './state/deadline.ts';
import type { RunState } from './state/run-state.ts';

// A message that goes on with a paused run: which run, how, and a yes or no settled
// without going on with it.

/** Paused runs are picked up within this long. */
const PAUSED_FOR_MS = 24 * 60 * 60_000;

/**
 * The asker's paused run in this conversation that this message goes on with: any
 * message answers the question it asked; after it stopped, only "try again". With its
 * state, when it can be read, or only the question it stopped on.
 */
export async function pausedRun(deps: AgentDeps, request: AgentRequest): Promise<Paused | null> {
  if (request.channelRef === null) return null;
  const now = deps.clock.now();
  const since = new Date(now.getTime() - PAUSED_FOR_MS);
  const paused = await deps.log.findPaused(request.scope, request.channelRef, since);
  if (paused === null) return null;
  // The same words again are the question sent once more (a retried job), not its answer.
  const fresh = request.question !== paused.question;
  const kind: Paused['kind'] | null =
    paused.outcome === 'needs_clarification' && fresh
      ? 'answer'
      : paused.outcome === 'needs_approval' && fresh
        ? 'approval'
        : paused.outcome === 'escalated' && isTryAgain(request.question)
          ? 'try_again'
          : null;
  if (kind === null) return null;
  return { id: paused.id, state: resumable(paused, now), question: paused.question, kind };
}

export const RESUMED_BY: Record<Paused['kind'], string> = {
  answer: 'answered',
  approval: 'approval answered',
  try_again: 'try again',
};

/**
 * A yes or no settled in fixed words, without going on with a run: to a paused run that
 * kept nothing or whose change was already decided, or a late one (see `answerLate`).
 * Null when the run goes on as usual.
 */
export async function settleApproval(
  deps: AgentDeps,
  request: AgentRequest,
  paused: Paused | null,
): Promise<AgentReply | null> {
  const { channelRef } = request;
  if (paused !== null && paused.kind !== 'approval') return null;
  // Only a plain yes or no can be a late answer: anything else is an ordinary message.
  if (paused === null && (channelRef === null || decisionOf(request.question) === null)) {
    return null;
  }
  const started = deps.clock.now();
  const deadline = createDeadline(deps.clock, LIMITS[request.surface]);
  try {
    const ctx: ToolContext = {
      scope: request.scope,
      asker: await deps.reader.member(request.scope),
      reader: deps.reader,
      now: started,
      resolve: () => undefined,
      calendar: deps.calendar ?? null,
      booking: deps.booking ?? null,
      signal: deadline.signalFor(false),
    };
    const tools = toolsetOf(deps, request).byName;
    const answered =
      paused !== null
        ? await answerWithoutRun(
            deps,
            ctx,
            tools,
            paused.id,
            request.question,
            paused.state === null,
          ).then((settled) => settled && { runId: paused.id, settled })
        : channelRef === null
          ? null
          : await answerLate(deps, ctx, tools, channelRef, request.question);
    if (answered === null) return null;
    return {
      runId: answered.runId,
      latencyMs: deps.clock.now().getTime() - started.getTime(),
      noReply: false,
      answer: answered.settled.answer,
      abstained: false,
      citations: [],
      outcome: answered.settled.outcome,
    };
  } finally {
    deadline.dispose();
  }
}

/** A paused run this message goes on with, and how. */
export interface Paused {
  id: string;
  state: RunState | null;
  question: string;
  /** Answers its question; answers the change it proposed; asks it to go on. */
  kind: 'answer' | 'approval' | 'try_again';
}

/** A run that already completed: its reply, when it was saved. A calendar answer never is. */
export function savedReply(saved: SavedRun): AgentReply | null {
  if (saved.status !== 'completed' || saved.outcome === null) return null;
  if (saved.answer === null && saved.outcome !== 'no_reply') return null;
  return {
    runId: saved.id,
    latencyMs: 0,
    noReply: saved.outcome === 'no_reply',
    answer: saved.answer ?? '',
    abstained: saved.outcome === 'insufficient_evidence' || saved.outcome === 'budget_exhausted',
    citations: saved.citations,
    outcome: saved.outcome,
  };
}

/** A run left running, failed or paused, whose saved state is still good: where it carries on. */
export function resumable(saved: SavedRun, now: Date): RunState | null {
  const { checkpoint } = saved;
  const { status } = saved;
  const paused = status === 'waiting_for_input' || status === 'waiting_for_approval';
  if (status !== 'running' && status !== 'failed' && !paused) return null;
  if (checkpoint === null || checkpoint.version !== CHECKPOINT_VERSION) return null;
  if (checkpoint.expiresAt <= now) return null;
  return fromCheckpoint(saved.id, checkpoint.state);
}
