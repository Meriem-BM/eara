import type { AgentReply, AgentRequest, RunFinish } from '@eara/core';
import { isTerminal } from '@eara/runtime';
import { resumeWithAnswer } from './actions/resume.ts';
import { greeted } from './answer/greeting.ts';
import type { AgentDeps } from './deps.ts';
import { finishing } from './finish.ts';
import { checkRequest } from './guardrails/input.ts';
import { checkReply } from './guardrails/output.ts';
import { type Finish, type MachineEvent, type MachineState, next } from './machine.ts';
import { keepLastStep, perform } from './perform.ts';
import { settleApproval } from './setup/approval.ts';
import { openRun } from './setup/open.ts';
import { pausedRun, resumable, savedReply } from './setup/paused.ts';
import { countSideCosts } from './setup/side-costs.ts';
import { asksFirstIn, onlyAsksFirst, toCheckpoint } from './state/checkpoint.ts';
import { askedToChangeMemory, forgot } from './tracing/memory.ts';
import { recordRun } from './tracing/save.ts';
import { recordTransition } from './tracing/trace.ts';
import type { CheckedReply } from './types/answer.ts';
import type { CheckedRequest } from './types/guardrails.ts';
import type { Paused } from './types/paused.ts';
import type { Run } from './types/run.ts';

// Drives a run from start to finish. `next` decides each move, and this file does the work,
// records it and saves the progress.

/** Why an earlier run continued, for the trace. */
const RESUMED_BY: Record<Paused['kind'], string> = {
  answer: 'answered',
  approval: 'approval answered',
  try_again: 'try again',
};

/** How the run ended, and the reply to send. */
interface Ended {
  finish: Finish | null;
  reply: CheckedReply | null;
}

/**
 * Answers one request, with the asker's own access. The same request sent again continues the
 * earlier run or returns its reply. An unexpected error fails the run and is thrown.
 */
export async function runAgent(given: AgentDeps, received: AgentRequest): Promise<AgentReply> {
  const { deps, countOn } = countSideCosts(given);
  // Remove secrets before anything reads, saves or sends the message.
  const { request: asked, ...incoming } = checkRequest(received);

  const startsNew = asked.startsNew === true;
  const paused = startsNew ? null : await pausedRun(deps, asked);
  const settled = startsNew ? null : await settleApproval(deps, asked, paused);
  if (settled !== null) return settled;

  // Nothing was saved, so we ask the original question again.
  const request = paused?.state === null ? { ...asked, question: paused.question } : { ...asked };
  const { scope, requestKey } = request;
  const saved = requestKey === undefined ? null : await deps.log.findRun(scope, requestKey);
  // A reply can't allow more than the run it continues.
  if (paused?.asksFirst || asksFirstIn(saved?.checkpoint ?? null)) request.asksFirst = true;
  // What a paused run last said was the question that this message answers.
  const replied = paused === null && saved !== null ? savedReply(saved) : null;
  if (replied !== null) return replied;

  const run = await openRun(deps, request, {
    paused,
    resumed: paused?.state ?? (saved && resumable(saved, deps.clock.now())),
    message: asked.question,
  });
  countOn(run.state.spent);
  countIncoming(run, incoming);

  let ended: Ended;
  try {
    if (run.resumed) await resume(run, paused, asked.question);
    ended = await drive(run);
  } catch (error) {
    await fail(run);
    throw error;
  } finally {
    run.deadline.dispose();
  }
  return conclude(run, ended);
}

/** Adds what we found in the asker's message to the run's checks. */
function countIncoming(
  { state: { checks } }: Run,
  { removed, hidden, flagged }: Omit<CheckedRequest, 'request'>,
): void {
  checks.removed.push(...removed);
  checks.hidden += removed.length + hidden;
  checks.flagged += flagged;
}

/** Settles the proposed change before anything else, and traces why the run continued. */
async function resume(run: Run, paused: Paused | null, message: string): Promise<void> {
  const { deps, state, ctx, toolset, limits } = run;
  if (paused?.kind === 'approval') {
    const resumed = { state, ctx, tools: toolset.byName, resultChars: limits.resultChars };
    await resumeWithAnswer(deps, resumed, message);
  }
  keepLastStep(run);
  recordTransition(state.trace, {
    from: 'saved',
    to: state.machine.phase,
    reason: paused === null ? 'resumed' : RESUMED_BY[paused.kind],
    at: deps.clock.now(),
  });
}

/** Moves the run from state to state until it ends. */
async function drive(run: Run): Promise<Ended> {
  const { state } = run;
  const ended: Ended = { finish: null, reply: null };
  while (!isTerminal(state.machine)) {
    // Nobody waits for the answer any more, so nothing else may start, least of all a change.
    if (run.request.signal?.aborted && state.machine.phase !== 'finish') {
      state.machine = { phase: 'finish', finish: { kind: 'declined' } };
    }
    if (state.machine.phase === 'finish') {
      ended.finish = finishing(state, state.machine.finish);
    }
    const { event, reply } = await perform(run);
    if (reply !== undefined) ended.reply = reply && lastCheck(run, reply, ended.finish);
    await move(run, event);
  }
  return ended;
}

/** Every reply goes through this check before it is sent. */
function lastCheck(run: Run, reply: CheckedReply, finish: Finish | null): CheckedReply {
  const { asker, wording } = run.ctx;
  const checked = checkReply(run.state, reply, {
    shared: run.request.scope.listenerIds !== undefined,
    finish: finish?.kind ?? null,
    actions: run.toolset.actions,
    wording,
    at: run.deps.clock.now(),
  });
  if (run.request.surface !== 'email') return checked;
  return { ...checked, answer: greeted(checked.answer, asker.displayName, wording.reply) };
}

/** Saves a paused run, logs how it ended and returns the reply. */
async function conclude(run: Run, { finish, reply }: Ended): Promise<AgentReply> {
  const { deps, state } = run;
  const { machine } = state;
  const outcome =
    machine.phase === 'completed' || machine.phase === 'waiting' ? machine.outcome : 'unavailable';
  if (machine.phase === 'waiting') {
    // We always need the state here, because the asker's reply will continue this run.
    run.saving = true;
    await save(run);
  }

  await dropRequest(run);
  await recordRun(deps, recordOf(run), { finish: runFinishOf(finish, reply), outcome }, reply);

  return {
    runId: state.runId,
    latencyMs: deps.clock.now().getTime() - state.startedAt.getTime(),
    answer: reply?.answer ?? '',
    abstained: reply?.abstained ?? false,
    citations: reply?.citations ?? [],
    outcome,
  };
}

/** A request to forget or correct something should not become a memory itself. */
async function dropRequest({ deps, request, state, toolset }: Run): Promise<void> {
  if (deps.editor === undefined || request.message === undefined) return;
  if (!askedToChangeMemory(state.trace.steps, toolset.byName)) return;
  await deps.editor.dropMessage(request.scope, request.message);
}

/** Moves to the next state, and saves the run unless it ended. */
async function move(run: Run, event: MachineEvent): Promise<void> {
  const { state } = run;
  const transition = next(state.machine, event);
  traceMove(run, state.machine, transition.state, transition.reason);
  state.machine = transition.state;
  if (!isTerminal(state.machine)) await save(run);
}

/**
 * Saves the state from just before the failure, so a retry can continue there. Then logs the
 * run as failed.
 */
async function fail(run: Run): Promise<void> {
  const { deps, state } = run;
  const resumeAt = state.machine;
  const transition = next(resumeAt, { type: 'crashed' });
  traceMove(run, resumeAt, transition.state, transition.reason);
  await save(run);
  state.machine = transition.state;
  await recordRun(deps, recordOf(run), { finish: 'failed', outcome: null }, null);
}

function traceMove(run: Run, from: MachineState, to: MachineState, reason: string): void {
  const at = run.deps.clock.now();
  recordTransition(run.state.trace, { from: from.phase, to: to.phase, reason, at });
}

async function save(run: Run): Promise<void> {
  if (!run.saving) return;
  const { deps, request, state } = run;
  const now = deps.clock.now();
  const asksFirst = request.asksFirst === true;
  // What the model wrote may quote the calendar or GitHub, so we save none of it. A retry starts over.
  if (state.unkeptCalls.size > 0) {
    run.saving = false;
    if (asksFirst) await deps.log.saveCheckpoint(request.scope, state.runId, onlyAsksFirst(now));
    else await deps.log.dropCheckpoint(request.scope, state.runId);
    return;
  }
  const checkpoint = toCheckpoint(state, now, asksFirst);
  run.saving = await deps.log.saveCheckpoint(request.scope, state.runId, checkpoint);
}

const recordOf = ({ request, state, toolset }: Run) => ({
  actions: toolset.actions,
  runId: state.runId,
  started: state.startedAt,
  request,
  trace: state.trace,
  evidence: state.evidence,
  checks: state.checks,
  forgot: forgot(state.trace.steps, toolset.byName),
});

/** How telemetry counts the run. An answer that found nothing counts as "abstain". */
function runFinishOf(finish: Finish | null, reply: CheckedReply | null): RunFinish {
  if (finish === null) return 'failed';
  return finish.kind === 'answer' && reply?.abstained === true ? 'abstain' : finish.kind;
}
