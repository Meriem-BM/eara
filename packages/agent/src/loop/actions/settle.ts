import type { AgentLog, AgentOperation, ConfirmationReader } from '@eara/core';
import type { Tool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import type { Wording } from '../../wording/wording.ts';
import { mayBeDecision, readDecision } from '../intent/read.ts';
import { applyDecision, DECLINED, type DecisionDeps } from './decide.ts';

// Settles a yes or no when the run that asked can't continue. The model isn't involved, so
// the reply is in fixed words.

const HOUR_MS = 60 * 60_000;

/** A repeated yes or no may be the same job being retried, so we accept it for this long. */
const RETRY_WINDOW_MS = HOUR_MS / 4;

/** For this long after a proposal expires, we tell the asker that it did. */
const TOLD_EXPIRED_FOR_MS = 24 * HOUR_MS;

/** How far back we look for the proposal behind a late answer. */
const LATE_FOR_MS = 2 * TOLD_EXPIRED_FOR_MS;

export interface SettleDeps extends DecisionDeps {
  log: AgentLog;
  replies?: ConfirmationReader;
}

/** What to reply, and how the run ended. */
export interface Settled {
  answer: string;
  outcome: 'answered' | 'declined';
}

/**
 * Used when we found the paused run but can't continue it, because it read a calendar and
 * saved nothing, or because the change was already decided. Returns null when the reply isn't
 * a yes or no, or when the run can continue by itself.
 */
export async function settlePaused(
  deps: SettleDeps,
  ctx: ToolContext,
  tools: ReadonlyMap<string, Tool>,
  paused: { runId: string; unsaved: boolean },
  message: string,
): Promise<Settled | null> {
  const operation = await deps.operations.latestOf(ctx.scope, paused.runId);
  if (operation === null) return null;
  // This run can continue and will read the reply itself.
  if (!paused.unsaved && operation.status === 'proposed') return null;

  const decision = await readDecision(deps.replies, message);
  if (decision !== null) return settle(deps, ctx, tools, operation, decision);

  // Nothing will come back to this proposal, so cancel it.
  if (paused.unsaved) {
    await deps.operations.decide(ctx.scope, operation.id, 'declined', deps.clock.now());
  }
  return null;
}

/**
 * Used when no paused run is found. The job may have been retried, or the answer may be late.
 * It looks at the asker's latest proposal in this chat, and returns null when the message
 * can't be about it.
 */
export async function settleLate(
  deps: SettleDeps,
  ctx: ToolContext,
  tools: ReadonlyMap<string, Tool>,
  channelRef: string,
  message: string,
): Promise<{ runId: string; settled: Settled } | null> {
  if (!mayBeDecision(deps.replies, message)) return null;
  const now = deps.clock.now();
  const since = new Date(now.getTime() - LATE_FOR_MS);
  const operation = await deps.operations.latestIn(ctx.scope, channelRef, since);
  if (operation === null || !stillAnswerable(operation, now)) return null;

  // Checked last, so other chat messages never cost a model call.
  const decision = await readDecision(deps.replies, message);
  if (decision === null) return null;
  const settled = await settle(deps, ctx, tools, operation, decision);
  return { runId: operation.runId, settled };
}

/** True when it was decided a moment ago, or is still waiting, or expired recently. */
function stillAnswerable({ status, decidedAt, expiresAt }: AgentOperation, now: Date): boolean {
  const since = (date: Date) => now.getTime() - date.getTime();
  if (decidedAt !== null && since(decidedAt) <= RETRY_WINDOW_MS) return true;
  const undecided = status === 'proposed' || status === 'expired';
  return undecided && since(expiresAt) <= TOLD_EXPIRED_FOR_MS;
}

/** Applies the yes or no, and completes the run if it is still paused. */
async function settle(
  deps: SettleDeps,
  ctx: ToolContext,
  tools: ReadonlyMap<string, Tool>,
  operation: AgentOperation,
  decision: 'yes' | 'no',
): Promise<Settled> {
  const wording = ctx.wording.approval;
  const outcome = await applyDecision(deps, ctx, tools.get(operation.tool), operation, decision);
  const settled: Settled =
    outcome === DECLINED
      ? { answer: wording.declined, outcome: 'declined' }
      : { answer: describe(outcome, wording), outcome: 'answered' };

  await deps.log.settlePaused(ctx.scope, operation.runId, {
    outcome: settled.outcome,
    finishedAt: deps.clock.now(),
  });
  return settled;
}

/** Tells the asker what happened, in the tool's own words or as an error. */
function describe(outcome: ToolOutcome, wording: Wording['approval']): string {
  if (outcome.ok) {
    return outcome.output.receipts.map(({ text }) => text).join(' ') || wording.done;
  }
  switch (outcome.error.code) {
    case 'unavailable':
    case 'out_of_time':
      return wording.unsure;
    case 'expired':
      return wording.expired;
    case 'already_done':
      return wording.alreadyTried;
    default:
      // Other errors are written for the model.
      return outcome.error.forPerson ? outcome.error.message : wording.failed;
  }
}
