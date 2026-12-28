import type { AgentReply, AgentRequest, SavedRun } from '@eara/core';
import type { AgentDeps } from '../deps.ts';
import { readTryAgain } from '../intent/read.ts';
import { fromCheckpoint } from '../state/checkpoint.ts';
import { CHECKPOINT_VERSION } from '../state/schema.ts';
import type { RunState } from '../state/types.ts';

// Finds an earlier run that this message continues, and what was saved of it.

/** After this long, a paused run can't be continued. */
const PAUSED_FOR_MS = 24 * 60 * 60_000;

/** Whether the message answers a question, answers a proposed change, or asks to try again. */
type ContinuedBy = 'answer' | 'approval' | 'try_again';

/** The paused run, and how this message continues it. */
export interface Paused {
  id: string;
  /** Null when it wasn't saved or can't be used. */
  state: RunState | null;
  question: string;
  kind: ContinuedBy;
}

/** Finds the paused run this message continues, or null when it starts something new. */
export async function pausedRun(deps: AgentDeps, request: AgentRequest): Promise<Paused | null> {
  if (request.channelRef === null) return null;
  const now = deps.clock.now();
  const since = new Date(now.getTime() - PAUSED_FOR_MS);
  const paused = await deps.log.findPaused(request.scope, request.channelRef, since);
  if (paused === null) return null;

  const kind = await continuedBy(deps, paused, request.question);
  if (kind === null) return null;
  return { id: paused.id, state: resumable(paused, now), question: paused.question, kind };
}

/**
 * Any message can answer a question Eara asked. A run that stopped because of a failure only
 * continues on "try again".
 */
async function continuedBy(
  deps: AgentDeps,
  paused: SavedRun & { question: string },
  message: string,
): Promise<ContinuedBy | null> {
  // The exact same question is a retried job, not an answer.
  const retried = message === paused.question;
  switch (paused.outcome) {
    case 'needs_clarification':
      return retried ? null : 'answer';
    case 'needs_approval':
      return retried ? null : 'approval';
    case 'escalated':
      return (await readTryAgain(deps.replies, message)) ? 'try_again' : null;
    default:
      return null;
  }
}

/** The saved state of an unfinished run, or null when it can't be used. */
export function resumable({ id, status, checkpoint }: SavedRun, now: Date): RunState | null {
  const ended = status === 'completed' || status === 'expired';
  if (ended || checkpoint === null) return null;
  if (checkpoint.version !== CHECKPOINT_VERSION || checkpoint.expiresAt <= now) return null;
  return fromCheckpoint(id, checkpoint.state);
}

/** The run ended this request with a reply, though it may wait for the asker's own. */
const hasReplied = ({ status, outcome }: SavedRun): boolean =>
  status === 'completed' || outcome === 'needs_clarification' || outcome === 'needs_approval';

/** The reply a run already gave. Answers that used a calendar are never saved. */
export function savedReply(saved: SavedRun): AgentReply | null {
  const { id, outcome, answer, citations } = saved;
  if (!hasReplied(saved) || outcome === null || answer === null) return null;
  return {
    runId: id,
    latencyMs: 0,
    answer,
    abstained: outcome === 'insufficient_evidence' || outcome === 'budget_exhausted',
    citations,
    outcome,
  };
}
