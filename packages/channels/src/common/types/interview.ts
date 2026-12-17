import type {
  AssistantStore,
  Clock,
  Connection,
  ConnectionDirectory,
  Ids,
  InboundMessage,
  InterviewState,
  Person,
  Scope,
} from '@eara/core';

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

/** The interview's state, read and saved in the founder's scope. */
export interface InterviewStore {
  load(scope: Scope): Promise<InterviewView>;
  save(scope: Scope, state: InterviewState): Promise<void>;
  /** Moves on and stores the answer together: if either fails, neither happened. */
  advance: AssistantStore['advanceInterview'];
}

export interface WebInterviewDeps {
  assistants: AssistantStore;
  connections: ConnectionDirectory;
  clock: Clock;
  ids: Ids;
  member(scope: Scope): Promise<Person>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
}
