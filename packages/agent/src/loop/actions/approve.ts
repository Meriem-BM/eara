import type {
  AgentLog,
  AgentOperation,
  AgentOperations,
  Clock,
  ReplyReader,
  ToolCall,
} from '@eara/core';
import { asData } from '@eara/guard';
import type { Tool, ToolContext, ToolOutcome } from '../../tools/definition.ts';
import type { MachineState } from '../machine.ts';
import type { RunState } from '../state/run-state.ts';
import { resultFor } from '../steps/result.ts';
import { executeOnce, settledOutcome } from './execute.ts';
import { mayBeDecision, readDecision } from './read-reply.ts';

// The asker's answer to a change the run proposed. A plain yes runs it, once; a no ends
// the run with nothing done; anything else declines this proposal and goes to the model
// as their reply, which may propose another. What they're told is what the operation
// came to, read back after deciding: another job, with the same yes, may have got there
// first.

/** A yes or no settled without the run: what to reply, and how the run ended. */
export interface Settled {
  answer: string;
  outcome: 'answered' | 'declined';
}

export interface ApprovalDeps {
  operations: AgentOperations;
  clock: Clock;
  replies?: ReplyReader;
}

const EXPIRED: ToolOutcome = {
  ok: false,
  error: {
    code: 'expired',
    message: 'That approval ran out: nothing was done. Ask again if you still want it.',
  },
};
const NOT_DONE: ToolOutcome = {
  ok: false,
  error: { code: 'not_done', message: 'Not done: they replied instead of saying yes or no.' },
};
const DECLINED = 'declined';

/** A yes or no to a late answer counts while a retried job could still be sending it. */
const RETRY_WINDOW_MS = 15 * 60_000;
/** An approval that ran out is said to have, for a day after. */
const TOLD_EXPIRED_FOR_MS = 24 * 60 * 60_000;
/** How far back a late answer's operation is looked for. */
const LATE_FOR_MS = 2 * TOLD_EXPIRED_FOR_MS;

const STEP: MachineState = { phase: 'step', finishOnly: false };

/**
 * What the asker's answer came to. A yes runs it once (or reads what it already came
 * to); a no declines it, unless it was already done; any other reply declines it too.
 * `declined` when nothing was done and they said no.
 */
async function decided(
  deps: ApprovalDeps,
  ctx: ToolContext,
  tool: Tool | undefined,
  operation: AgentOperation,
  decision: 'yes' | 'no' | null,
): Promise<ToolOutcome | typeof DECLINED> {
  const now = deps.clock.now();
  const verdict = decision === 'yes' ? 'approved' : 'declined';
  const moved = await deps.operations.decide(ctx.scope, operation.id, verdict, now);
  const current = moved ? null : await deps.operations.get(ctx.scope, operation.id);
  const status = moved ? verdict : (current?.status ?? 'expired');
  if (decision === 'yes') {
    if (!['approved', 'executing', 'applied', 'failed'].includes(status)) return EXPIRED;
    if (tool?.effect !== 'action') return EXPIRED;
    // A yes given later than the run began: "has it passed?" is asked of now.
    return executeOnce(deps, { ...ctx, now }, tool, operation);
  }
  // They said no, or something else: say what was done anyway, if anything was.
  if (status === 'applied' || status === 'executing') return settledOutcome(current);
  return decision === 'no' ? DECLINED : NOT_DONE;
}

/** With the run restored: the answer decides, and the run goes on from there. */
export async function answerApproval(
  deps: ApprovalDeps,
  run: {
    state: RunState;
    ctx: ToolContext;
    tools: ReadonlyMap<string, Tool>;
    resultChars: number;
  },
  message: string,
): Promise<void> {
  const { state, ctx } = run;
  const { pending } = state;
  state.pending = null;
  const operation =
    pending === null ? null : await deps.operations.get(ctx.scope, pending.operationId);
  if (pending === null || operation === null) {
    state.machine = STEP;
    return;
  }
  const decision = await readDecision(deps.replies, message);
  const startedAt = deps.clock.now();
  const outcome = await decided(deps, ctx, run.tools.get(pending.tool), operation, decision);
  if (outcome === DECLINED) {
    state.machine = { phase: 'finish', finish: { kind: 'declined' } };
    return;
  }
  const call: ToolCall = { id: pending.callId, name: pending.tool, input: operation.input };
  const timing = {
    startedAt,
    latencyMs: deps.clock.now().getTime() - startedAt.getTime(),
    cached: false,
    retries: 0,
  };
  state.messages.push({
    role: 'tool',
    results: [resultFor(state, call, outcome, 'action', timing, run.resultChars)],
  });
  if (decision !== 'yes') {
    state.messages.push({
      role: 'user',
      content: asData('reply_from_asker', message),
    });
  }
  state.machine = STEP;
}

/**
 * A yes or no settled in fixed words, without the run: when it kept nothing (it read a
 * calendar), or the operation was already decided (by an earlier yes whose run didn't
 * save). The run is completed. Null for any other reply to an unsaved run: the proposal
 * is declined, and the reply asked as a new run. Null too when the run can go on itself.
 */
export async function answerWithoutRun(
  deps: ApprovalDeps & { log: AgentLog },
  ctx: ToolContext,
  tools: ReadonlyMap<string, Tool>,
  runId: string,
  message: string,
  unsaved: boolean,
): Promise<Settled | null> {
  const operation = await deps.operations.latestOf(ctx.scope, runId);
  if (operation === null) return null;
  // A run that can go on reads the reply itself: read here, it would be read twice.
  if (!unsaved && operation.status === 'proposed') return null;
  const decision = await readDecision(deps.replies, message);
  if (decision === null) {
    if (unsaved)
      await deps.operations.decide(ctx.scope, operation.id, 'declined', deps.clock.now());
    return null;
  }
  return settle(deps, ctx, tools, operation, decision);
}

/**
 * A plain yes or no with no paused run to take it: a job sent again after its run
 * finished, or an answer that came after the run could be found. Settled from the
 * asker's latest operation in this conversation, when the answer can be for it. Null
 * when it can't: the message is an ordinary one.
 */
export async function answerLate(
  deps: ApprovalDeps & { log: AgentLog },
  ctx: ToolContext,
  tools: ReadonlyMap<string, Tool>,
  channelRef: string,
  message: string,
): Promise<{ runId: string; settled: Settled } | null> {
  if (!mayBeDecision(deps.replies, message)) return null;
  const now = deps.clock.now().getTime();
  const since = new Date(now - LATE_FOR_MS);
  const operation = await deps.operations.latestIn(ctx.scope, channelRef, since);
  if (operation === null) return null;
  const { status, decidedAt, expiresAt } = operation;
  const justDecided = decidedAt !== null && now - decidedAt.getTime() <= RETRY_WINDOW_MS;
  const waiting = status === 'proposed' || status === 'expired';
  const recentlyLapsed = now - expiresAt.getTime() <= TOLD_EXPIRED_FOR_MS;
  if (!justDecided && !(waiting && recentlyLapsed)) return null;
  // Read only now, when there is a proposal it can answer: no model call for other chat.
  const decision = await readDecision(deps.replies, message);
  if (decision === null) return null;
  const settled = await settle(deps, ctx, tools, operation, decision);
  return { runId: operation.runId, settled };
}

async function settle(
  deps: ApprovalDeps & { log: AgentLog },
  ctx: ToolContext,
  tools: ReadonlyMap<string, Tool>,
  operation: AgentOperation,
  decision: 'yes' | 'no',
): Promise<Settled> {
  const outcome = await decided(deps, ctx, tools.get(operation.tool), operation, decision);
  const settled: Settled =
    outcome === DECLINED
      ? { answer: "Okay, I won't.", outcome: 'declined' }
      : { answer: said(outcome), outcome: 'answered' };
  // Only a run still paused is completed; one that finished keeps how it ended.
  await deps.log.settlePaused(ctx.scope, operation.runId, {
    outcome: settled.outcome,
    finishedAt: deps.clock.now(),
  });
  return settled;
}

/** What it came to, in fixed words: the tool's own account of it, or what went wrong. */
function said(outcome: ToolOutcome): string {
  if (outcome.ok) {
    const done = outcome.output.receipts.map((item) => item.text).join(' ');
    return done === '' ? 'Done.' : done;
  }
  if (outcome.error.code === 'unavailable') {
    return 'It may or may not have gone through: check before trying again.';
  }
  return outcome.error.message;
}
