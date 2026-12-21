import type { AgentOutcome } from '@eara/core';
import {
  createMachine,
  type MachineEvent as Event,
  type MachineState as State,
  type StepState,
} from '@eara/runtime';
import type { AnswerInput } from '../tools/run/finish.ts';

// Eara's run on the runtime's machine: how it may finish, and which finishes wait for the
// asker. The driver in run.ts performs each state.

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

export type MachineState = State<Finish, AgentOutcome, WaitReason>;
export type MachineEvent = Event<Finish, AgentOutcome>;

/** Where a question or an approval goes on: with the answer, at a step that may do anything. */
const AFTER_REPLY: StepState = { phase: 'step', finishOnly: false };

export const { next } = createMachine<Finish, AgentOutcome, WaitReason>({
  outOfBudget: { kind: 'out_of_budget' },
  unavailable: (resumeAt) => ({ kind: 'escalate', failed: 'model', resumeAt }),
  waitOf: (finish) => {
    switch (finish.kind) {
      case 'escalate':
        return { reason: 'escalate', resumeAt: finish.resumeAt };
      case 'approve':
      case 'clarify':
        return { reason: finish.kind, resumeAt: AFTER_REPLY };
      default:
        return null;
    }
  },
});
