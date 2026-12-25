import type {
  AssistantStore,
  ConversationMessage,
  ConversationParticipant,
  InboundMessage,
  InterviewState,
  Scope,
} from '@eara/core';
import type { InterviewView } from './interview.ts';

/** The interview's state, read and saved in the founder's scope. */
export interface InterviewStore {
  load(scope: Scope): Promise<InterviewView>;
  save(scope: Scope, state: InterviewState): Promise<void>;
  /** Moves on and stores the answer together: if either fails, neither happened. */
  advance: AssistantStore['advanceInterview'];
}

export function createInterviewStore(assistants: AssistantStore): InterviewStore {
  return {
    load: async (scope) => {
      const { canEdit, name, role, company, interview } = await assistants.get(scope);
      return { canEdit, assistant: { name, role, company }, state: interview };
    },
    save: assistants.setInterview,
    advance: assistants.advanceInterview,
  };
}

export const interviewRef = (workspaceId: string) => `interview:${workspaceId}`;

/** An answer as everyone in the company will know it: kept with the question it answers. */
export const interviewMessage = (
  channel: 'telegram' | 'web',
  workspaceId: string,
  founder: ConversationParticipant,
  question: string,
  message: ConversationMessage,
  /** Whether the interview is over: the answers are read now, not once it goes quiet. */
  last: boolean,
): InboundMessage => ({
  channel,
  threadExternalId: interviewRef(workspaceId),
  title: 'Company interview',
  audience: [founder],
  sharedWithCompany: true,
  ...(last ? { endsThread: true } : {}),
  message: { ...message, text: `${asked(question)}${message.text}` },
});

const asked = (question: string) => `Q: ${question}\nA: `;

/** What the founder sent as an answer to this question, without the question. */
export const answersTo = (question: string, sent: readonly InboundMessage[]) =>
  sent
    .filter(({ message }) => message.text.startsWith(asked(question)))
    .map(({ message }) => ({
      externalId: message.externalId,
      text: message.text.slice(asked(question).length),
    }));
