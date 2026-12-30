import type { RunState } from './state.ts';

/** The paused run, and how this message continues it. */
export interface Paused {
  id: string;
  /** Null when it wasn't saved or can't be used. */
  state: RunState | null;
  question: string;
  kind: ContinuedBy;
  /** Its request said to change nothing without a yes. */
  asksFirst: boolean;
}

/** Whether the message answers a question, answers a proposed change, or asks to try again. */
export type ContinuedBy = 'answer' | 'approval' | 'try_again';
