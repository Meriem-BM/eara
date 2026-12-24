import {
  type AssistantStore,
  type Clock,
  type Connection,
  type ConnectionDirectory,
  EaraError,
  type Ids,
  type InboundMessage,
  type InterviewAnswer,
  type InterviewStatus,
  type Person,
  type Scope,
} from '@eara/core';
import {
  answeredInterview,
  currentExample,
  currentQuestion,
  type InterviewView,
} from './interview.ts';
import { firstQuestion, INTERVIEW } from './questions.ts';
import { createInterviewStore, interviewMessage, interviewRef } from './store.ts';

export interface WebInterviewDeps {
  assistants: AssistantStore;
  connections: ConnectionDirectory;
  clock: Clock;
  ids: Ids;
  member(scope: Scope): Promise<Person>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
}

/** The interview in the web app. */
export function createWebInterview(deps: WebInterviewDeps) {
  const { connections, clock, ids } = deps;
  const interview = createInterviewStore(deps.assistants);

  async function answer(scope: Scope, email: string, body: InterviewAnswer) {
    const view = await interview.load(scope);
    if (!view.canEdit) throw new EaraError('forbidden', 'Only the owner answers the interview');
    const question = currentQuestion(view.state);
    if (question === null || body.step !== view.state.step) {
      throw new EaraError('conflict', 'That question was already answered');
    }
    const ref = interviewRef(scope.workspaceId);
    const connection = await connections.findConnection('web', ref);
    if (connection === null) throw new EaraError('not_found', 'No interview for this workspace');

    const founder = {
      name: (await deps.member(scope)).displayName,
      handles: [{ kind: 'email' as const, value: email.toLowerCase() }],
    };
    const message = {
      externalId: ids.uuid(),
      sender: founder,
      at: clock.now().toISOString(),
      text: body.text,
    };
    // Never turns Telegram's interview on: while it's on, the founder's private messages
    // there become company knowledge.
    const { kind, next } = answeredInterview(view.state);
    const state = { step: next.step, active: view.state.active && next.active };
    await interview.advance(scope, view.state, state, async () => {
      await deps.buffer(
        connection,
        interviewMessage('web', scope.workspaceId, founder, question, message, kind === 'done'),
      );
    });
    return statusOf({ ...view, state });
  }

  return {
    status: async (scope: Scope) => statusOf(await interview.load(scope)),
    answer,
  };
}

const statusOf = ({ state, canEdit }: InterviewView): InterviewStatus => ({
  step: state.step,
  total: INTERVIEW.questions.length,
  question: currentQuestion(state),
  example: currentExample(state),
  active: state.active,
  canAnswer: canEdit,
  firstQuestion: firstQuestion(state),
});
