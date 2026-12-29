import type { Progress } from '../progress.ts';
import type { BudgetCheck } from './budget.ts';
import type { ToolCall } from './model.ts';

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
