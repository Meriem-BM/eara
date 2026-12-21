import type { AgentRequest, AssistantIdentity, ToolCall } from '@eara/core';
import { isEaraError } from '@eara/core';
import {
  type CallCache,
  checkBudget,
  type Deadline,
  type Limits,
  madeProgress,
  progressOf,
} from '@eara/runtime';
import type { ToolContext, ToolOutcome } from '../tools/definition.ts';
import type { CheckedReply } from './answer/citations.ts';
import { outcomeOf } from './answer/outcome.ts';
import { replyFor } from './answer/reply.ts';
import type { AgentDeps } from './deps.ts';
import { assessCompletion, needsRepair, repairMessage } from './evaluate/completion.ts';
import { goalFrom } from './evaluate/goal.ts';
import { progressNote } from './evaluate/progress.ts';
import type { Finish, MachineEvent } from './machine.ts';
import { errorText } from './messages.ts';
import type { RunState } from './state/run-state.ts';
import { executeCalls, type ToolRun } from './steps/calls.ts';
import { type Toolset, takeStep } from './steps/step.ts';

// What each state of the machine does, as the event it produced.

/** The first wait before a read briefly unavailable is tried again. */
const RETRY_DELAY_MS = 250;

/** One request's run, as the driver holds it while it moves the machine. */
export interface Run {
  deps: AgentDeps;
  request: AgentRequest;
  assistant: AssistantIdentity;
  limits: Limits;
  deadline: Deadline;
  ctx: ToolContext;
  toolset: Toolset;
  state: RunState;
  /** This request's reads, served again without running; not saved. */
  cache: CallCache<ToolOutcome>;
  /** What the instruction check said of each item it read; not saved. */
  screened: Map<string, boolean>;
  /**
   * Whether its state is saved: only a request that may be sent again can resume, and
   * never once it read a calendar, or once its run was ended elsewhere.
   */
  saving: boolean;
  /** It goes on with a paused or saved run, rather than a new one. */
  resumed: boolean;
}

type Performed = { event: MachineEvent; reply?: CheckedReply | null };

/** What the current state does, as the event it produced. */
export async function perform(run: Run): Promise<Performed> {
  const machine = run.state.machine;
  switch (machine.phase) {
    case 'intake':
      return { event: { type: 'admitted', budget: budgetOf(run) } };
    case 'evaluate':
      return { event: evaluate(run) };
    case 'step':
      return { event: await step(run, machine.finishOnly) };
    case 'act':
      return { event: await act(run, machine.calls) };
    case 'finish':
      return finish(run, machine.finish);
    case 'completed':
    case 'failed':
    case 'waiting':
      throw new Error(`Nothing to perform in ${machine.phase}`);
  }
}

const budgetOf = ({ deps, limits, deadline, state }: Run) =>
  checkBudget(limits, state.spent, deadline.at, deps.clock.now());

function evaluate(run: Run): MachineEvent {
  const { limits, state } = run;
  const budget = budgetOf(run);
  const measured = progressOf(state.progress.stepsWithoutProgress, limits.stallSteps);
  // Told once already (an answer went back since): carry on, not told again.
  const progress = measured === 'stalled' && state.progress.noted ? 'moving' : measured;
  if (progress === 'stalled' && budget.verdict === 'open') {
    state.progress.stalls += 1;
    state.progress.noted = true;
    state.messages.push({ role: 'user', content: progressNote(state.progress.tried) });
  }
  return { type: 'evaluated', budget, progress };
}

async function step(run: Run, finishOnly: boolean): Promise<MachineEvent> {
  const signal = run.deadline.signalFor(finishOnly);
  run.ctx.signal = signal;
  try {
    const taken = await takeStep(run.deps, run.state, {
      toolset: run.toolset,
      limits: run.limits,
      finishOnly,
      signal,
    });
    return { type: 'model_called', ...taken };
  } catch (error) {
    // Cut off by the deadline, not broken.
    if (signal.aborted) return { type: 'model_timed_out' };
    // Out of retries in a chat: the asker is told, and may say "try again" there. An
    // email's job retries it instead; with no conversation, it fails as before.
    const { surface, channelRef } = run.request;
    const inChat = surface === 'chat' && channelRef !== null;
    if (isEaraError(error) && error.code === 'unavailable' && inChat) {
      return { type: 'model_unavailable' };
    }
    throw error;
  }
}

async function act(run: Run, calls: ToolCall[]): Promise<MachineEvent> {
  const { state } = run;
  const refsBefore = state.ledger.entries().length;
  const { results, proposal } = await executeCalls(
    run.deps.clock,
    toolRunOf(run),
    run.toolset.byName,
    calls,
    run.limits.maxCallsPerStep,
  );
  // A proposed action's result comes with the asker's answer, in a message of its own.
  if (results.length > 0) state.messages.push({ role: 'tool', results });
  if (proposal !== null) {
    return { type: 'approval_needed', finish: { kind: 'approve', ...proposal } };
  }
  state.goal = goalFrom(calls, results, state.goal);
  const refs = { refs: state.ledger.entries().length };
  if (madeProgress({ refs: refsBefore }, refs, results, run.toolset.actions)) {
    state.progress = { ...state.progress, stepsWithoutProgress: 0, tried: [], noted: false };
  } else {
    state.progress.stepsWithoutProgress += 1;
    state.progress.tried.push(...calls);
  }
  return { type: 'calls_ran' };
}

/** What a step's calls run with: the run's state, its caches, the gate, and the time left. */
function toolRunOf({ deps, limits, deadline, state, ctx, cache, screened, request }: Run): ToolRun {
  const reserveAt = deadline.at.getTime() - limits.reserveMs;
  return {
    ...state,
    ctx,
    cache,
    resultChars: limits.resultChars,
    screened,
    screen: {
      check: deps.instructions ?? null,
      signal: ctx.signal,
      timeLeftMs: () => reserveAt - deps.clock.now().getTime(),
    },
    actions: {
      operations: deps.operations,
      ids: deps.ids,
      clock: deps.clock,
      runId: state.runId,
      canAsk: request.repliesElsewhere !== true,
    },
    retry: {
      baseMs: deps.retryDelayMs ?? RETRY_DELAY_MS,
      random: Math.random,
      max: limits.maxRetries,
      until: new Date(reserveAt),
    },
  };
}

async function finish(run: Run, asked: Finish): Promise<Performed> {
  const { deps, state } = run;
  const { scope } = run.request;
  const final = finishing(state, asked);
  const reply = await replyFor(final, {
    ledger: state.ledger,
    assistant: run.assistant,
    shared: scope.listenerIds !== undefined,
    cite: (cited) => deps.reader.cite(scope, cited),
  });
  if (final.kind === 'clarify') state.clarifications += 1;
  if (final.kind === 'approve') state.pending = pendingOf(state, final);
  if (final.kind === 'escalate' || final.kind === 'clarify' || final.kind === 'approve') {
    return { event: { type: 'paused', outcome: outcomeOf(final, reply) }, reply };
  }
  if (final.kind !== 'answer' || reply === null) {
    return { event: { type: 'replied', outcome: outcomeOf(final, reply) }, reply };
  }
  const completion = assessCompletion(state.goal, final.input, reply);
  if (needsRepair(completion) && state.repairs === 0) {
    state.repairs += 1;
    state.fallback = final;
    sendBack(state, final.callId, repairMessage(completion));
    return { event: { type: 'needs_repair' } };
  }
  return { event: { type: 'replied', outcome: outcomeOf(final, reply, completion) }, reply };
}

/** The change that waits for the asker's yes, and the tool that proposed it. */
function pendingOf(state: RunState, proposed: Extract<Finish, { kind: 'approve' }>) {
  const tool = state.messages
    .findLast((message) => message.role === 'assistant')
    ?.toolCalls.find((call) => call.id === proposed.callId)?.name;
  return { operationId: proposed.operationId, callId: proposed.callId, tool: tool ?? '' };
}

/** Out of budget, or stopped, after an answer went back: that answer goes out, as it stood. */
export const finishing = (state: RunState, finish: Finish): Finish =>
  (finish.kind === 'out_of_budget' || finish.kind === 'escalate') && state.fallback !== null
    ? state.fallback
    : finish;

/**
 * The answer goes back as its call's result. Every other call of that step gets one too
 * (not run: the step finished), since a model call left without a result is refused.
 */
function sendBack(state: RunState, answerCallId: string, message: string): void {
  const last = state.messages.at(-1);
  const calls = last?.role === 'assistant' ? last.toolCalls : [];
  state.messages.push({
    role: 'tool',
    results: calls.map((call) => ({
      callId: call.id,
      name: call.name,
      isError: true,
      output:
        call.id === answerCallId
          ? errorText({ code: 'incomplete', message })
          : errorText({ code: 'not_run', message: 'The step finished; this call was not run.' }),
    })),
  });
}
