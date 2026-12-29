import type { InterviewState } from '@eara/core';

export interface InterviewView {
  /** Whether the person in the chat owns the workspace: only they run the interview. */
  canEdit: boolean;
  assistant: { name: string; role: string; company: string };
  state: InterviewState;
}

/** The interview moves on: the next question to ask, or the end. */
export interface InterviewProgress {
  kind: 'ask' | 'done';
  next: InterviewState;
  text: string;
}

export type InterviewMove = InterviewProgress | { kind: 'refuse'; text: string };
