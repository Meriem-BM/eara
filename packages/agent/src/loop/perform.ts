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
import {
  assessCompletion,
  type Completion,
  needsRepair,
  repairMessage,
} from './evaluate/completion.ts';
import { goalFrom } from './evaluate/goal.ts';
import { progressNote } from './evaluate/progress.ts';
import type { Finish, MachineEvent } from './machine.ts';
import type { PendingChange, RunState } from './state/types.ts';
import { executeCalls, type ToolRun } from './steps/calls.ts';
import { errorText, resultsOfLastStep } from './steps/messages.ts';
import { type Toolset, takeStep } from './steps/step.ts';

// Does the work of each state and returns what happened as an event.

/** The first wait before trying a failed read again. */
const RETRY_DELAY_MS = 250;

/** These ways of ending wait for the asker's reply. */
const WAITS: ReadonlySet<Finish['kind']> = new Set(['clarify', 'approve', 'escalate']);

/** Everything we need while working on one request. */
export interface Run {
  deps: AgentDeps;
  request: AgentRequest;
  assistant: AssistantIdentity;
  limits: Limits;
  deadline: Deadline;
  ctx: ToolContext;
  toolset: Toolset;
  state: RunState;
  /** Results of this request's reads, so none runs twice. Not saved. */
  cache: CallCache<ToolOutcome>;
  /** What the instruction check said about each item. Not saved. */
  screened: Map<string, boolean>;
  /**
   * Whether to save the run's state. We only save when the request can be retried, and we stop
   * after a calendar was read or when the run ended elsewhere.
   */
  saving: boolean;
  /** True when this continues an earlier run. */
  resumed: boolean;
}

type Performed = { event: MachineEvent; reply?: CheckedReply | null };

/** Does the current state's work and returns what happened. */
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

/** What is left of the steps, time and cost this request may use. */
const budgetOf = ({ deps, limits, deadline, state }: Run) =>
  checkBudget(limits, state.spent, deadline.at, deps.clock.now());

/** Checks what is left, and tells the model when it is stuck. */
function evaluate(run: Run): MachineEvent {
  const { limits, state } = run;
  const budget = budgetOf(run);
  const measured = progressOf(state.progress.stepsWithoutProgress, limits.stallSteps);

  // The model was already told it is stuck, so don't tell it again.
  const progress = measured === 'stalled' && state.progress.noted ? 'moving' : measured;
  if (progress === 'stalled' && budget.verdict === 'open') {
    state.progress.stalls += 1;
    state.progress.noted = true;
    state.messages.push({ role: 'user', content: progressNote(state.progress.tried) });
  }
  return { type: 'evaluated', budget, progress };
}

/** Asks the model what to do next. */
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
    // We ran out of time. The model didn't fail.
    if (signal.aborted) return { type: 'model_timed_out' };

    // In a chat, we tell the asker, who can say "try again". An email job is retried by itself.
    const { surface, channelRef } = run.request;
    const inChat = surface === 'chat' && channelRef !== null;
    if (isEaraError(error) && error.code === 'unavailable' && inChat) {
      return { type: 'model_unavailable' };
    }
    throw error;
  }
}

/** Runs the tools the model asked for. */
async function act(run: Run, calls: ToolCall[]): Promise<MachineEvent> {
  const { state } = run;
  const refsBefore = state.evidence.entries().length;
  const { results, proposal } = await executeCalls(
    run.deps.clock,
    toolRunOf(run),
    run.toolset.byName,
    calls,
    run.limits.maxCallsPerStep,
  );
  // A proposed change gets its result later, when the asker answers.
  if (results.length > 0) state.messages.push({ role: 'tool', results });
  if (proposal !== null) {
    return { type: 'approval_needed', finish: { kind: 'approve', ...proposal } };
  }

  state.goal = goalFrom(calls, results, state.goal);
  const refs = { refs: state.evidence.entries().length };
  if (madeProgress({ refs: refsBefore }, refs, results, run.toolset.actions)) {
    state.progress = { ...state.progress, stepsWithoutProgress: 0, tried: [], noted: false };
  } else {
    state.progress.stepsWithoutProgress += 1;
    state.progress.tried.push(...calls);
  }
  return { type: 'calls_ran' };
}

/** Collects what a step's tool calls need to run. */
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

/** Builds the reply. An incomplete answer goes back to the model once. */
async function finish(run: Run, asked: Finish): Promise<Performed> {
  const { deps, state } = run;
  const { scope } = run.request;
  const final = finishing(state, asked);
  const reply = await replyFor(final, {
    evidence: state.evidence,
    assistant: run.assistant,
    wording: run.ctx.wording,
    shared: scope.listenerIds !== undefined,
    cite: (cited) => deps.reader.cite(scope, cited),
  });

  let completion: Completion | null = null;
  if (final.kind === 'answer' && reply !== null) {
    completion = assessCompletion(state.goal, final.input, reply);
    if (needsRepair(completion) && state.repairs === 0) {
      sendBack(state, final, completion);
      return { event: { type: 'needs_repair' } };
    }
  }

  if (final.kind === 'clarify') state.clarifications += 1;
  if (final.kind === 'approve') state.pending = pendingOf(state, final);
  const type = WAITS.has(final.kind) ? 'paused' : 'replied';
  return { event: { type, outcome: outcomeOf(final, reply, completion) }, reply };
}

/** Sends an answer back to the model, saying what is missing. */
function sendBack(
  state: RunState,
  answer: Extract<Finish, { kind: 'answer' }>,
  completion: Completion,
): void {
  state.repairs += 1;
  state.fallback = answer;
  const output = errorText({ code: 'incomplete', message: repairMessage(completion) });
  const results = resultsOfLastStep(state.messages, (call) =>
    call.id === answer.callId ? { output, isError: true } : null,
  );
  state.messages.push(results);
}

/** The proposed change, and the tool that proposed it. */
function pendingOf(state: RunState, proposed: Extract<Finish, { kind: 'approve' }>): PendingChange {
  const tool = state.messages
    .findLast((message) => message.role === 'assistant')
    ?.toolCalls.find((call) => call.id === proposed.callId)?.name;
  return { operationId: proposed.operationId, callId: proposed.callId, tool: tool ?? '' };
}

/**
 * If we sent an answer back to be fixed and then ran out of time or budget, the original
 * answer goes out.
 */
export const finishing = (state: RunState, finish: Finish): Finish =>
  (finish.kind === 'out_of_budget' || finish.kind === 'escalate') && state.fallback !== null
    ? state.fallback
    : finish;
