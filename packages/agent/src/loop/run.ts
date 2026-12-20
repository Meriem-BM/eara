import type { AgentReply, AgentRequest, RunFinish } from '@eara/core';
import { LIMITS } from '../limits.ts';
import type { ToolContext } from '../tools/definition.ts';
import { answerApproval } from './actions/approve.ts';
import type { CheckedReply } from './answer/citations.ts';
import { checkRequest } from './checks/incoming.ts';
import { checkReply } from './checks/reply.ts';
import type { AgentDeps } from './deps.ts';
import { type Finish, isTerminal, type MachineEvent, type MachineState, next } from './machine.ts';
import {
  type Paused,
  pausedRun,
  RESUMED_BY,
  resumable,
  savedReply,
  settleApproval,
} from './paused.ts';
import { finishing, perform, type Run } from './perform.ts';
import { recordRun } from './record/save.ts';
import { recordTransition } from './record/trace.ts';
import { withReply } from './recover/resume.ts';
import { startRun, toolsetOf, UNNAMED_ASSISTANT } from './start.ts';
import { toCheckpoint } from './state/checkpoint.ts';
import { createDeadline } from './state/deadline.ts';
import type { RunState } from './state/run-state.ts';
import { createCallCache } from './steps/cache.ts';

/**
 * One run, as a state machine: `next` decides each move; this performs it (a model step,
 * the calls it made, the reply), traces it and saves where the run got to. Reads run in
 * the asker's scope; every citation is checked against what this run's tools returned.
 * A request sent again under the same key resumes its run, or gets its reply back. An
 * unexpected failure fails the run (its state kept for a retry) and is thrown, never
 * shown to the model.
 */
export async function runAgent(deps: AgentDeps, received: AgentRequest): Promise<AgentReply> {
  // Secrets are out of it before anything reads it, saves it or sends it on.
  const { request: asked, ...incoming } = checkRequest(received);
  const paused = await pausedRun(deps, asked);
  const settled = await settleApproval(deps, asked, paused);
  if (settled !== null) return settled;
  // Nothing saved to go on from: the question it stopped on, asked again (with the
  // asker's reply, when it was a question or a change put to them).
  const request =
    paused !== null && paused.state === null ? { ...asked, question: paused.question } : asked;
  const saved =
    request.requestKey === undefined
      ? null
      : await deps.log.findRun(request.scope, request.requestKey);
  const given = saved === null ? null : savedReply(saved);
  if (given !== null) return given;

  const run = await openRun(deps, request, {
    paused,
    resumed: paused?.state ?? (saved === null ? null : resumable(saved, deps.clock.now())),
    reply: asked.question,
  });
  const { checks } = run.state;
  checks.removed.push(...incoming.removed);
  checks.hidden += incoming.removed.length + incoming.hidden;
  checks.flagged += incoming.flagged;

  let ended: Ended;
  try {
    ended = await drive(run, paused, asked.question);
  } catch (error) {
    await fail(run);
    throw error;
  } finally {
    run.deadline.dispose();
  }
  return conclude(run, ended);
}

/** What a run was opened from: a paused or saved run to go on with, and the asker's message. */
interface Opening {
  paused: Paused | null;
  resumed: RunState | null;
  reply: string;
}

/** The run this request goes on with, or a new one, with everything it runs with. */
async function openRun(deps: AgentDeps, request: AgentRequest, opening: Opening): Promise<Run> {
  const { paused, resumed } = opening;
  const assistant = request.assistant ?? UNNAMED_ASSISTANT;
  const asker = await deps.reader.member(request.scope);
  const state = resumed ?? (await startRun(deps, request, assistant, asker));
  if (resumed !== null) {
    const { machine } = state;
    // A paused run goes on from where it stopped.
    if (machine.phase === 'waiting') state.machine = machine.resumeAt;
    if (paused?.kind === 'answer') withReply(state, opening.reply);
  } else if (paused !== null && paused.kind !== 'try_again') {
    // It asked already: this run answers with what they said.
    if (paused.kind === 'answer') state.clarifications = 1;
    state.messages.push({
      role: 'user',
      content: `<reply_from_asker>${JSON.stringify(opening.reply)}</reply_from_asker>`,
    });
  }

  const limits = LIMITS[request.surface];
  const deadline = createDeadline(deps.clock, limits);
  const ctx: ToolContext = {
    scope: request.scope,
    asker,
    reader: deps.reader,
    now: state.startedAt,
    ...(request.asOf === undefined ? {} : { asOf: request.asOf }),
    resolve: (ref) => state.ledger.get(ref),
    calendar: deps.calendar ?? null,
    booking: deps.booking ?? null,
    signal: deadline.signalFor(false),
  };
  return {
    deps,
    request,
    assistant,
    limits,
    deadline,
    ctx,
    toolset: toolsetOf(deps, request),
    state,
    cache: createCallCache(),
    saving: request.requestKey !== undefined,
    resumed: resumed !== null,
  };
}

/** How the machine ended: the finish it took, and the reply as it goes out. */
interface Ended {
  finish: Finish | null;
  reply: CheckedReply | null;
}

/** Moves the machine until it ends, every reply through the last check. */
async function drive(run: Run, paused: Paused | null, message: string): Promise<Ended> {
  const { deps, state } = run;
  if (run.resumed) {
    // A change it proposed: the asker's answer decides it first.
    if (paused?.kind === 'approval') {
      const { ctx, toolset, limits } = run;
      await answerApproval(
        deps,
        { state, ctx, tools: toolset.byName, resultChars: limits.resultChars },
        message,
      );
    }
    recordTransition(state.trace, {
      from: 'saved',
      to: state.machine.phase,
      reason: paused === null ? 'resumed' : RESUMED_BY[paused.kind],
      at: deps.clock.now(),
    });
  }
  let ended: Ended = { finish: null, reply: null };
  while (!isTerminal(state.machine)) {
    if (state.machine.phase === 'finish') {
      ended = { ...ended, finish: finishing(state, state.machine.finish) };
    }
    const performed = await perform(run);
    if (performed.reply !== undefined) {
      const reply =
        performed.reply === null
          ? null
          : checkReply(state, performed.reply, {
              shared: run.request.scope.listenerIds !== undefined,
              proposal: ended.finish?.kind === 'approve',
              at: deps.clock.now(),
            });
      ended = { ...ended, reply };
    }
    await move(run, performed.event);
  }
  return ended;
}

/** Saves a run that waits for its asker, logs how it ended, and gives the reply. */
async function conclude(run: Run, { finish, reply }: Ended): Promise<AgentReply> {
  const { deps, state } = run;
  const { machine } = state;
  const outcome =
    machine.phase === 'completed' || machine.phase === 'waiting' ? machine.outcome : 'no_reply';
  if (machine.phase === 'waiting') {
    // Kept for the person's reply, whether or not this request could be sent again.
    run.saving = true;
    await save(run);
  }
  await recordRun(deps, recordOf(run), { finish: runFinishOf(finish, reply), outcome }, reply);
  return {
    runId: state.runId,
    latencyMs: deps.clock.now().getTime() - state.startedAt.getTime(),
    noReply: reply === null,
    answer: reply?.answer ?? '',
    abstained: reply?.abstained ?? false,
    citations: reply?.citations ?? [],
    outcome,
  };
}

/** Moves to the next state, traces the move, and saves where the run is unless it ended. */
async function move(run: Run, event: MachineEvent): Promise<void> {
  const { state } = run;
  const transition = next(state.machine, event);
  traceMove(run, state.machine, transition.state, transition.reason);
  state.machine = transition.state;
  if (!isTerminal(state.machine)) await save(run);
}

/**
 * The run failed: its state is saved as it stood before (with the failure in its trace),
 * so the same request sent again resumes there; then it is logged as failed.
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
  // What the model wrote after reading a calendar may quote it: none of it is kept, so a
  // retry starts over and reads the calendar again.
  if (state.unkeptCalls.size > 0) {
    run.saving = false;
    await deps.log.dropCheckpoint(request.scope, state.runId);
    return;
  }
  const checkpoint = toCheckpoint(state, deps.clock.now());
  run.saving = await deps.log.saveCheckpoint(request.scope, state.runId, checkpoint);
}

const recordOf = ({ request, state, toolset }: Run) => ({
  actions: toolset.actions,
  runId: state.runId,
  started: state.startedAt,
  request,
  trace: state.trace,
  ledger: state.ledger,
  checks: state.checks,
});

/** How the run finished, as telemetry counts it: an answer that found nothing is an abstention. */
function runFinishOf(finish: Finish | null, reply: CheckedReply | null): RunFinish {
  if (finish === null) return 'failed';
  return finish.kind === 'answer' && reply?.abstained === true ? 'abstain' : finish.kind;
}
