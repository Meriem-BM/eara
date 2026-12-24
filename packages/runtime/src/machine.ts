import { BUDGET_REASONS, type BudgetCheck, type BudgetReason } from './budget.ts';
import type { ToolCall } from './model.ts';
import type { Progress } from './progress.ts';

// Decides what a run does next. The agent does the work of each state, then reports what
// happened as an event, and `next` answers with the new state.
//
// The agent chooses how a run can finish (`Finish`), how it ended (`Outcome`), and why it may
// wait for a person (`Wait`).

export type MachineState<Finish, Outcome, Wait extends string> =
  | { phase: 'intake' }
  | StepState
  /** Run the tools the model asked for. */
  | { phase: 'act'; calls: ToolCall[] }
  /** Check what is left, and whether the run is getting anywhere. */
  | { phase: 'evaluate' }
  /** Build the reply and send it. */
  | { phase: 'finish'; finish: Finish }
  | { phase: 'completed'; outcome: Outcome }
  /** The run is saved, and continues from `resumeAt` when the person replies. */
  | { phase: 'waiting'; for: 'input'; reason: Wait; resumeAt: StepState; outcome: Outcome }
  | { phase: 'failed' };

/** Ask the model what to do. With `finishOnly`, it can only end the run. */
export type StepState = { phase: 'step'; finishOnly: boolean };

export type MachineEvent<Finish, Outcome> =
  | { type: 'admitted'; budget: BudgetCheck }
  /** `finish` is set when the model chose to end the run. */
  | { type: 'model_called'; finish: Finish | null; calls: ToolCall[] }
  | { type: 'model_timed_out' }
  /** The model still doesn't answer after its retries. */
  | { type: 'model_unavailable' }
  | { type: 'calls_ran' }
  /** A change needs a yes from the person. */
  | { type: 'approval_needed'; finish: Finish }
  | { type: 'evaluated'; budget: BudgetCheck; progress: Progress }
  | { type: 'replied'; outcome: Outcome }
  /** The reply was sent, and the run waits for the person. */
  | { type: 'paused'; outcome: Outcome }
  /** The answer has a problem the model can fix, so it goes back. */
  | { type: 'needs_repair' }
  | { type: 'crashed' };

export interface Transition<Finish, Outcome, Wait extends string> {
  state: MachineState<Finish, Outcome, Wait>;
  /** Why it moved, in fixed words, so it is safe to log. */
  reason: string;
}

/** What the agent decides. */
export interface MachineRules<Finish, Wait extends string> {
  /** How a run ends when it has used everything it may. */
  outOfBudget: Finish;
  /** How a run stops when the model doesn't answer. It can continue later from `resumeAt`. */
  unavailable(resumeAt: StepState): Finish;
  /** Why this finish waits for a person, or null when it ends the run. */
  waitOf(finish: Finish): { reason: Wait; resumeAt: StepState } | null;
}

export interface Machine<Finish, Outcome, Wait extends string> {
  /** Throws when the event can't happen in this state, because that is a bug. */
  next(
    state: MachineState<Finish, Outcome, Wait>,
    event: MachineEvent<Finish, Outcome>,
  ): Transition<Finish, Outcome, Wait>;
}

/** What made a run finish early. */
export type StopReason = BudgetReason | 'stalled';

const STOP_REASONS: readonly StopReason[] = [...BUDGET_REASONS, 'stalled'];

export function createMachine<Finish, Outcome, Wait extends string>(
  rules: MachineRules<Finish, Wait>,
): Machine<Finish, Outcome, Wait> {
  type State = MachineState<Finish, Outcome, Wait>;
  type Event = MachineEvent<Finish, Outcome>;
  type Move = Transition<Finish, Outcome, Wait>;

  /** Returns null when the event can't happen in this state. */
  function moveFrom(state: State, event: Event): Move | null {
    if (isTerminal(state)) return null;
    if (event.type === 'crashed') return to({ phase: 'failed' }, 'crashed');
    switch (state.phase) {
      case 'intake':
        return event.type === 'admitted' ? byBudget(event.budget) : null;
      case 'step':
        return fromStep(state, event);
      case 'act':
        return fromAct(event);
      case 'evaluate':
        return event.type === 'evaluated' ? byProgress(event.budget, event.progress) : null;
      case 'finish':
        return fromFinish(state.finish, event);
      case 'completed':
      case 'waiting':
      case 'failed':
        return null;
    }
  }

  function fromStep(state: StepState, event: Event): Move | null {
    switch (event.type) {
      case 'model_called':
        if (event.finish !== null) return finish(event.finish, 'finishing call');
        return state.finishOnly
          ? finish(rules.outOfBudget, 'no finishing call on the last step')
          : to({ phase: 'act', calls: event.calls }, 'tool calls');
      case 'model_timed_out':
        return state.finishOnly
          ? finish(rules.outOfBudget, 'out of budget: time')
          : lastStep('finish only: time');
      case 'model_unavailable':
        return finish(rules.unavailable(state), 'escalate: model unavailable');
      default:
        return null;
    }
  }

  function fromAct(event: Event): Move | null {
    switch (event.type) {
      case 'calls_ran':
        return to({ phase: 'evaluate' }, 'calls ran');
      case 'approval_needed':
        return finish(event.finish, 'approval needed');
      default:
        return null;
    }
  }

  function fromFinish(finished: Finish, event: Event): Move | null {
    switch (event.type) {
      case 'replied':
        return to({ phase: 'completed', outcome: event.outcome }, 'replied');
      case 'needs_repair':
        return to({ phase: 'evaluate' }, 'repair');
      case 'paused': {
        const wait = rules.waitOf(finished);
        if (wait === null) return null;
        const { reason, resumeAt } = wait;
        const { outcome } = event;
        return to({ phase: 'waiting', for: 'input', reason, resumeAt, outcome }, 'paused');
      }
      default:
        return null;
    }
  }

  function byBudget(budget: BudgetCheck): Move {
    switch (budget.verdict) {
      case 'open':
        return step('admitted');
      case 'finish_only':
        return lastStep(`finish only: ${budget.reason}`);
      case 'exhausted':
        return finish(rules.outOfBudget, `out of budget: ${budget.reason}`);
    }
  }

  /** The budget comes first. A stalled run gets one more normal step, and then has to finish. */
  function byProgress(budget: BudgetCheck, progress: Progress): Move {
    if (budget.verdict !== 'open' || progress === 'moving') return byBudget(budget);
    return progress === 'stalled' ? step('stalled') : lastStep('finish only: stalled');
  }

  const to = (state: State, reason: string): Move => ({ state, reason });
  const step = (reason: string) => to({ phase: 'step', finishOnly: false }, reason);
  const lastStep = (reason: string) => to({ phase: 'step', finishOnly: true }, reason);
  const finish = (how: Finish, reason: string) => to({ phase: 'finish', finish: how }, reason);

  return {
    next(state, event) {
      const move = moveFrom(state, event);
      if (move === null) throw new Error(`No transition from ${state.phase} on ${event.type}`);
      return move;
    },
  };
}

/** True when this request is over, even if the run can continue later. */
export const isTerminal = ({ phase }: { phase: string }): boolean =>
  phase === 'completed' || phase === 'failed' || phase === 'waiting';

/** Reads from a move's reason which limit made the run finish early, if any. */
export function stopReasonIn(reason: string): StopReason | null {
  const [, limit] = /^(?:finish only|out of budget): (\w+)$/.exec(reason) ?? [];
  return STOP_REASONS.find((each) => each === limit) ?? null;
}
