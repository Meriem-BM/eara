import type { ToolCall } from '@eara/core';
import { isEaraError } from '@eara/core';
import { checkBudget, madeProgress, progressOf } from '@eara/runtime';
import { goalFrom } from './evaluate/goal.ts';
import { progressNote } from './evaluate/progress.ts';
import { finish } from './finish.ts';
import type { MachineEvent } from './machine.ts';
import { executeCalls } from './steps/calls.ts';
import { takeStep } from './steps/step.ts';
import type { Performed, Run } from './types/run.ts';
import type { ToolRun } from './types/steps.ts';

// Does the work of each state and returns what happened as an event.

/** The first wait before trying a failed read again. */
const RETRY_DELAY_MS = 250;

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

/** A run that continues may have one step left, and that one is for the reply. */
export function keepLastStep(run: Run): void {
  const { state } = run;
  if (state.machine.phase !== 'step' || budgetOf(run).verdict === 'open') return;
  state.machine = { phase: 'step', finishOnly: true };
}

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
      mayStart: () => {
        if (request.signal?.aborted) return false;
        request.onChange?.();
        return true;
      },
    },
    retry: {
      baseMs: deps.retryDelayMs ?? RETRY_DELAY_MS,
      random: Math.random,
      max: limits.maxRetries,
      until: new Date(reserveAt),
    },
  };
}
