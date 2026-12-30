import type { AgentOutcome } from '@eara/core';
import {
  createMachine,
  type MachineEvent as Event,
  type MachineState as State,
  type StepState,
} from '@eara/runtime';
import type { AnswerInput } from '../tools/run/finish.ts';

// The ways Eara's run can end, and which of them wait for the asker. The runtime provides the
// machine itself, and run.ts drives it.

/** The ways a run can end. */
export type Finish =
  /** We keep the call's id, so we can send the answer back to be fixed. */
  | { kind: 'answer'; input: AnswerInput; callId: string }
  | { kind: 'reply'; text: string }
  | { kind: 'introduce' }
  /** Gives the asker the follow-up to a call. Null for their latest one. */
  | { kind: 'follow_up'; who: string | null }
  | { kind: 'out_of_budget' }
  /** Asks one question. We keep the call's id, so the asker's reply can become its result. */
  | { kind: 'clarify'; question: string; callId: string }
  /** Proposes a change and waits for the asker's yes. */
  | { kind: 'approve'; operationId: string; callId: string; description: string }
  /** The asker said no, so nothing was done. */
  | { kind: 'declined' }
  /** The model isn't responding. The run stops and can continue later from `resumeAt`. */
  | { kind: 'escalate'; failed: 'model'; resumeAt: StepState };

/** Why a run is waiting for the asker. */
export type WaitReason = 'clarify' | 'escalate' | 'approve';

export type MachineState = State<Finish, AgentOutcome, WaitReason>;
export type MachineEvent = Event<Finish, AgentOutcome>;

/** After the asker replies, the run continues with a normal step. */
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
