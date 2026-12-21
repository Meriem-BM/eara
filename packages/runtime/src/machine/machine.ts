import type { BudgetCheck } from '../budget/budget.ts';
import type { ToolCall } from '../model/chat-model.ts';
import type { Progress } from '../progress/progress.ts';

// A run as states, and the one function that moves it between them. Pure: a driver
// performs each state (a model step, tool calls, the reply) and feeds what happened back
// in as an event. A pair the table has no row for is a bug in the driver.
//
// What a run may finish with is the agent's own (`Finish`), as is what it ends with
// (`Outcome`) and why it may wait for a person (`Wait`): the rules say which finishes wait.

/** A model step, where a paused run picks up again. */
export type StepState = { phase: 'step'; finishOnly: boolean };

export type MachineState<Finish, Outcome, Wait extends string> =
  | { phase: 'intake' }
  /** Ask the model; on the last step it may only finish. */
  | StepState
  /** Run the calls the model made. */
  | { phase: 'act'; calls: ToolCall[] }
  /** Decide what comes next from what the calls returned and what is left. */
  | { phase: 'evaluate' }
  | { phase: 'finish'; finish: Finish }
  | { phase: 'completed'; outcome: Outcome }
  /** Ended this request, saved to go on from `resumeAt` when the person replies. */
  | { phase: 'waiting'; for: 'input'; reason: Wait; resumeAt: StepState; outcome: Outcome }
  | { phase: 'failed' };

export type MachineEvent<Finish, Outcome> =
  | { type: 'admitted'; budget: BudgetCheck }
  /** `finish`: the step's finishing call, when it made one. */
  | { type: 'model_called'; finish: Finish | null; calls: ToolCall[] }
  | { type: 'model_timed_out' }
  /** The model is out of retries on a failure that could pass. */
  | { type: 'model_unavailable' }
  /** The reply went out, and the run waits for the person. */
  | { type: 'paused'; outcome: Outcome }
  | { type: 'calls_ran' }
  /** A call proposed a change that waits for a person's yes. */
  | { type: 'approval_needed'; finish: Finish }
  | { type: 'evaluated'; budget: BudgetCheck; progress: Progress }
  | { type: 'replied'; outcome: Outcome }
  /** The answer falls short in a way the model can fix: it goes back. */
  | { type: 'needs_repair' }
  | { type: 'crashed' };

export interface Transition<Finish, Outcome, Wait extends string> {
  state: MachineState<Finish, Outcome, Wait>;
  /** Why, in a few fixed words: safe to trace, never content. */
  reason: string;
}

/** What the agent decides; the machine decides the rest. */
export interface MachineRules<Finish, Wait extends string> {
  /** How a run ends when its budget is spent. */
  outOfBudget: Finish;
  /** How it stops when the model can't be reached, to go on at `resumeAt` later. */
  unavailable(resumeAt: StepState): Finish;
  /** Whether a finish waits for the person, why, and where it goes on; null when it ends the run. */
  waitOf(finish: Finish): { reason: Wait; resumeAt: StepState } | null;
}

export interface Machine<Finish, Outcome, Wait extends string> {
  next(
    state: MachineState<Finish, Outcome, Wait>,
    event: MachineEvent<Finish, Outcome>,
  ): Transition<Finish, Outcome, Wait>;
}

export const isTerminal = (state: { phase: string }): boolean =>
  state.phase === 'completed' || state.phase === 'failed' || state.phase === 'waiting';

export function createMachine<Finish, Outcome, Wait extends string>(
  rules: MachineRules<Finish, Wait>,
): Machine<Finish, Outcome, Wait> {
  type State = MachineState<Finish, Outcome, Wait>;
  type Event = MachineEvent<Finish, Outcome>;
  type Move = Transition<Finish, Outcome, Wait>;
  const outOfBudget = (reason: string): Move => ({
    state: { phase: 'finish', finish: rules.outOfBudget },
    reason,
  });

  function byBudget(budget: BudgetCheck): Move {
    if (budget.verdict === 'open') {
      return { state: { phase: 'step', finishOnly: false }, reason: 'admitted' };
    }
    if (budget.verdict === 'finish_only') {
      return {
        state: { phase: 'step', finishOnly: true },
        reason: `finish only: ${budget.reason}`,
      };
    }
    return outOfBudget(`out of budget: ${budget.reason}`);
  }

  /** The budget decides first; with room left, a run that stopped getting anywhere is told, then may only finish. */
  function byProgress(budget: BudgetCheck, progress: Progress): Move {
    if (budget.verdict !== 'open' || progress === 'moving') return byBudget(budget);
    return progress === 'stalled'
      ? { state: { phase: 'step', finishOnly: false }, reason: 'stalled' }
      : { state: { phase: 'step', finishOnly: true }, reason: 'finish only: stalled' };
  }

  function fromStep(state: StepState, event: Event): Move | null {
    switch (event.type) {
      case 'model_called':
        if (event.finish !== null) {
          return { state: { phase: 'finish', finish: event.finish }, reason: 'finishing call' };
        }
        return state.finishOnly
          ? outOfBudget('no finishing call on the last step')
          : { state: { phase: 'act', calls: event.calls }, reason: 'tool calls' };
      case 'model_unavailable':
        return {
          state: { phase: 'finish', finish: rules.unavailable(state) },
          reason: 'escalate: model unavailable',
        };
      case 'model_timed_out':
        return state.finishOnly
          ? outOfBudget('out of budget: time')
          : { state: { phase: 'step', finishOnly: true }, reason: 'finish only: time' };
      default:
        return null;
    }
  }

  function fromAct(event: Event): Move | null {
    if (event.type === 'calls_ran') return { state: { phase: 'evaluate' }, reason: 'calls ran' };
    if (event.type === 'approval_needed') {
      return { state: { phase: 'finish', finish: event.finish }, reason: 'approval needed' };
    }
    return null;
  }

  function fromFinish(finish: Finish, event: Event): Move | null {
    if (event.type === 'replied') {
      return { state: { phase: 'completed', outcome: event.outcome }, reason: 'replied' };
    }
    if (event.type === 'needs_repair') return { state: { phase: 'evaluate' }, reason: 'repair' };
    const wait = event.type === 'paused' ? rules.waitOf(finish) : null;
    if (event.type !== 'paused' || wait === null) return null;
    const { reason, resumeAt } = wait;
    return {
      state: { phase: 'waiting', for: 'input', reason, resumeAt, outcome: event.outcome },
      reason: 'paused',
    };
  }

  function transitionFrom(state: State, event: Event): Move | null {
    switch (state.phase) {
      case 'intake':
        return event.type === 'admitted' ? byBudget(event.budget) : null;
      case 'evaluate':
        return event.type === 'evaluated' ? byProgress(event.budget, event.progress) : null;
      case 'step':
        return fromStep(state, event);
      case 'act':
        return fromAct(event);
      case 'finish':
        return fromFinish(state.finish, event);
      case 'completed':
      case 'failed':
      case 'waiting':
        return null;
    }
  }

  return {
    next(state, event) {
      if (event.type === 'crashed' && !isTerminal(state)) {
        return { state: { phase: 'failed' }, reason: 'crashed' };
      }
      const transition = transitionFrom(state, event);
      if (transition === null)
        throw new Error(`No transition from ${state.phase} on ${event.type}`);
      return transition;
    },
  };
}
