import type { AgentOutcome, ToolCall } from '@eara/core';
import type { AnswerInput } from '../tools/run/finish.ts';
import type { Progress } from './evaluate/progress.ts';
import type { BudgetCheck } from './state/budget.ts';

// The run as states, and the one function that moves it between them. Pure: the driver
// in run.ts performs each state (a model step, tool calls, the reply) and feeds what
// happened back in as an event. A pair the table has no row for is a bug in the driver.

/** How a run ends: an answer, a reply in its own words, an introduction, nothing to say, or out of budget. */
export type Finish =
  /** The call's id, so an answer sent back can be answered as that call's result. */
  | { kind: 'answer'; input: AnswerInput; callId: string }
  | { kind: 'reply'; text: string }
  | { kind: 'no_reply' }
  | { kind: 'introduce' }
  | { kind: 'out_of_budget' }
  /** One question back; the call's id, so the asker's answer can be its result. */
  | { kind: 'clarify'; question: string; callId: string }
  /** A change that waits for the asker's yes: the operation, and the call it answers. */
  | { kind: 'approve'; operationId: string; callId: string; description: string }
  /** The asker said no to it: nothing was done. */
  | { kind: 'declined' }
  /** It can't go on (the model isn't answering): it stops, to resume at `resumeAt`. */
  | { kind: 'escalate'; failed: 'model'; resumeAt: StepState };

/** Why a run waits for the person. */
export type WaitReason = 'clarify' | 'escalate' | 'approve';

/** A model step, where a paused run picks up again. */
export type StepState = { phase: 'step'; finishOnly: boolean };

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
  /**
   * Ended this request, saved to go on from `resumeAt` when the person replies: to the
   * question it asked (any message), or after it stopped (only "try again").
   */
  | {
      phase: 'waiting';
      for: 'input';
      reason: WaitReason;
      resumeAt: StepState;
      outcome: AgentOutcome;
    }
  | { phase: 'failed' };

export type Phase = MachineState['phase'];

export type MachineEvent =
  | { type: 'admitted'; budget: BudgetCheck }
  | { type: 'model_called'; finish: Finish | null; calls: ToolCall[] }
  | { type: 'model_timed_out' }
  /** The model is out of retries on a failure that could pass. */
  | { type: 'model_unavailable' }
  /** The reply went out, and the run waits for the person. */
  | { type: 'paused'; outcome: AgentOutcome }
  | { type: 'calls_ran' }
  /** A call proposed a change that waits for the asker's yes. */
  | { type: 'approval_needed'; finish: Finish }
  | { type: 'evaluated'; budget: BudgetCheck; progress: Progress }
  | { type: 'replied'; outcome: AgentOutcome }
  /** The answer falls short in a way the model can fix: it goes back, once. */
  | { type: 'needs_repair' }
  | { type: 'crashed' };

export interface Transition {
  state: MachineState;
  /** Why, in a few fixed words: traced, never content. */
  reason: string;
}

const OUT_OF_BUDGET: Finish = { kind: 'out_of_budget' };

export const isTerminal = (state: MachineState): boolean =>
  state.phase === 'completed' || state.phase === 'failed' || state.phase === 'waiting';

export function next(state: MachineState, event: MachineEvent): Transition {
  if (event.type === 'crashed' && !isTerminal(state)) {
    return { state: { phase: 'failed' }, reason: 'crashed' };
  }
  switch (state.phase) {
    case 'intake':
      if (event.type === 'admitted') return byBudget(event.budget);
      break;
    case 'evaluate':
      if (event.type === 'evaluated') return byProgress(event.budget, event.progress);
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
      if (event.type === 'model_unavailable') {
        const finish: Finish = { kind: 'escalate', failed: 'model', resumeAt: state };
        return { state: { phase: 'finish', finish }, reason: 'escalate: model unavailable' };
      }
      if (event.type === 'model_timed_out') {
        return state.finishOnly
          ? { state: { phase: 'finish', finish: OUT_OF_BUDGET }, reason: 'out of budget: time' }
          : { state: { phase: 'step', finishOnly: true }, reason: 'finish only: time' };
      }
      break;
    case 'act':
      if (event.type === 'calls_ran') return { state: { phase: 'evaluate' }, reason: 'calls ran' };
      if (event.type === 'approval_needed') {
        return { state: { phase: 'finish', finish: event.finish }, reason: 'approval needed' };
      }
      break;
    case 'finish':
      if (event.type === 'replied') {
        return { state: { phase: 'completed', outcome: event.outcome }, reason: 'replied' };
      }
      if (event.type === 'needs_repair') return { state: { phase: 'evaluate' }, reason: 'repair' };
      if (event.type === 'paused' && state.finish.kind === 'escalate') {
        const { resumeAt } = state.finish;
        return { state: waiting('escalate', resumeAt, event.outcome), reason: 'paused' };
      }
      if (event.type === 'paused' && state.finish.kind === 'approve') {
        // The asker's yes runs it; the model then goes on from the result.
        const resumeAt: StepState = { phase: 'step', finishOnly: false };
        return { state: waiting('approve', resumeAt, event.outcome), reason: 'paused' };
      }
      if (event.type === 'paused' && state.finish.kind === 'clarify') {
        // The answer comes back as the next message, for a step that may do anything.
        const resumeAt: StepState = { phase: 'step', finishOnly: false };
        return { state: waiting('clarify', resumeAt, event.outcome), reason: 'paused' };
      }
      break;
    case 'completed':
    case 'failed':
    case 'waiting':
      break;
  }
  throw new Error(`No transition from ${state.phase} on ${event.type}`);
}

const waiting = (reason: WaitReason, resumeAt: StepState, outcome: AgentOutcome): MachineState => ({
  phase: 'waiting',
  for: 'input',
  reason,
  resumeAt,
  outcome,
});

/** The budget decides first; with room left, a run that stopped getting anywhere is told, then may only finish. */
function byProgress(budget: BudgetCheck, progress: Progress): Transition {
  if (budget.verdict !== 'open' || progress === 'moving') return byBudget(budget);
  return progress === 'stalled'
    ? { state: { phase: 'step', finishOnly: false }, reason: 'stalled' }
    : { state: { phase: 'step', finishOnly: true }, reason: 'finish only: stalled' };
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
