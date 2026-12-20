import type { AgentOutcome, ToolCall } from '@eara/core';
import type { AnswerInput } from '../tools/run/finish.ts';
import type { BudgetCheck } from './state/budget.ts';

// The run as states, and the one function that moves it between them. Pure: the driver
// in run.ts performs each state (a model step, tool calls, the reply) and feeds what
// happened back in as an event. A pair the table has no row for is a bug in the driver.

/** How a run ends: an answer, a reply in its own words, an introduction, nothing to say, or out of budget. */
export type Finish =
  | { kind: 'answer'; input: AnswerInput }
  | { kind: 'reply'; text: string }
  | { kind: 'no_reply' }
  | { kind: 'introduce' }
  | { kind: 'out_of_budget' };

export type MachineState =
  | { phase: 'intake' }
  /** Ask the model; on the last step it may only finish. */
  | { phase: 'step'; finishOnly: boolean }
  /** Run the calls the model made. */
  | { phase: 'act'; calls: ToolCall[] }
  /** Decide what comes next from what the calls returned and what is left. */
  | { phase: 'evaluate' }
  | { phase: 'finish'; finish: Finish }
  | { phase: 'completed'; outcome: AgentOutcome }
  | { phase: 'failed' };

export type Phase = MachineState['phase'];

export type MachineEvent =
  | { type: 'admitted'; budget: BudgetCheck }
  | { type: 'model_called'; finish: Finish | null; calls: ToolCall[] }
  | { type: 'model_timed_out' }
  | { type: 'calls_ran' }
  | { type: 'evaluated'; budget: BudgetCheck }
  | { type: 'replied'; outcome: AgentOutcome }
  | { type: 'crashed' };

export interface Transition {
  state: MachineState;
  /** Why, in a few fixed words: traced, never content. */
  reason: string;
}

const OUT_OF_BUDGET: Finish = { kind: 'out_of_budget' };

export const isTerminal = (state: MachineState): boolean =>
  state.phase === 'completed' || state.phase === 'failed';

export function next(state: MachineState, event: MachineEvent): Transition {
  if (event.type === 'crashed' && !isTerminal(state)) {
    return { state: { phase: 'failed' }, reason: 'crashed' };
  }
  switch (state.phase) {
    case 'intake':
      if (event.type === 'admitted') return byBudget(event.budget);
      break;
    case 'evaluate':
      if (event.type === 'evaluated') return byBudget(event.budget);
      break;
    case 'step':
      if (event.type === 'model_called') {
        if (event.finish !== null) {
          return { state: { phase: 'finish', finish: event.finish }, reason: 'finishing call' };
        }
        return state.finishOnly
          ? {
              state: { phase: 'finish', finish: OUT_OF_BUDGET },
              reason: 'no finishing call on the last step',
            }
          : { state: { phase: 'act', calls: event.calls }, reason: 'tool calls' };
      }
      if (event.type === 'model_timed_out') {
        return state.finishOnly
          ? { state: { phase: 'finish', finish: OUT_OF_BUDGET }, reason: 'out of budget: time' }
          : { state: { phase: 'step', finishOnly: true }, reason: 'finish only: time' };
      }
      break;
    case 'act':
      if (event.type === 'calls_ran') return { state: { phase: 'evaluate' }, reason: 'calls ran' };
      break;
    case 'finish':
      if (event.type === 'replied') {
        return { state: { phase: 'completed', outcome: event.outcome }, reason: 'replied' };
      }
      break;
    case 'completed':
    case 'failed':
      break;
  }
  throw new Error(`No transition from ${state.phase} on ${event.type}`);
}

function byBudget(budget: BudgetCheck): Transition {
  if (budget.verdict === 'open') {
    return { state: { phase: 'step', finishOnly: false }, reason: 'admitted' };
  }
  if (budget.verdict === 'finish_only') {
    return {
      state: { phase: 'step', finishOnly: true },
      reason: `finish only: ${budget.reason}`,
    };
  }
  return {
    state: { phase: 'finish', finish: OUT_OF_BUDGET },
    reason: `out of budget: ${budget.reason}`,
  };
}
