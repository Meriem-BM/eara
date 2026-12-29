import type { AssistantStore, InterviewState, Scope } from '@eara/core';
import type { InterviewView } from './interview.ts';

/** The interview's state, read and saved in the founder's scope. */
export interface InterviewStore {
  load(scope: Scope): Promise<InterviewView>;
  save(scope: Scope, state: InterviewState): Promise<void>;
  /** Moves on and stores the answer together: if either fails, neither happened. */
  advance: AssistantStore['advanceInterview'];
}
