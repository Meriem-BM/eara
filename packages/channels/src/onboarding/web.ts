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
import { STEPS } from './constants/questions.ts';
import { answeredInterview, currentQuestion, firstQuestion } from './interview.ts';
import { answersTo, createInterviewStore, interviewMessage, interviewRef } from './store.ts';
import type { InterviewView } from './types/interview.ts';

interface WebInterviewDeps {
  assistants: AssistantStore;
  connections: ConnectionDirectory;
  clock: Clock;
  ids: Ids;
  member(scope: Scope): Promise<Person>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** What this member sent on a thread. */
  sent(scope: Scope, threadExternalId: string): Promise<InboundMessage[]>;
  /** Keeps a message in the place of earlier ones. */
  replace(
    connection: Connection,
    message: InboundMessage,
    earlier: readonly string[],
  ): Promise<void>;
}

/** The interview in the web app. */
export function createWebInterview(deps: WebInterviewDeps) {
  const interview = createInterviewStore(deps.assistants);

  async function status(scope: Scope): Promise<InterviewStatus> {
    const view = await interview.load(scope);
    const sent = view.canEdit ? await deps.sent(scope, interviewRef(scope.workspaceId)) : [];
    return statusOf(view, sent);
  }

  async function answer(scope: Scope, email: string, body: InterviewAnswer) {
    const view = await ownersView(scope);
    const question = currentQuestion(view.state);
    if (question === null || body.step !== view.state.step) {
      throw new EaraError('conflict', 'That question was already answered');
    }
    // Never turns Telegram's interview on: while it's on, the founder's private messages
    // there become company knowledge.
    const { kind, next } = answeredInterview(view.state);
    const state = { step: next.step, active: view.state.active && next.active };
    const { connection, message } = await answerFrom(
      scope,
      email,
      question,
      body.text,
      kind === 'done',
    );
    await interview.advance(scope, view.state, state, async () => {
      await deps.buffer(connection, message);
    });
    return status(scope);
  }

  /** The founder says it better. The interview stays where it is. */
  async function correct(scope: Scope, email: string, body: InterviewAnswer) {
    const { state } = await ownersView(scope);
    const question = body.step < state.step ? STEPS[body.step]?.question : undefined;
    if (question === undefined) throw new EaraError('conflict', 'Not answered yet');

    const over = currentQuestion(state) === null;
    const { connection, message } = await answerFrom(scope, email, question, body.text, over);
    const earlier = answersTo(question, await deps.sent(scope, message.threadExternalId));
    await deps.replace(
      connection,
      message,
      earlier.map(({ externalId }) => externalId),
    );
    return status(scope);
  }

  async function ownersView(scope: Scope): Promise<InterviewView> {
    const view = await interview.load(scope);
    if (!view.canEdit) throw new EaraError('forbidden', 'Only the owner answers the interview');
    return view;
  }

  async function answerFrom(
    scope: Scope,
    email: string,
    question: string,
    text: string,
    last: boolean,
  ) {
    const { workspaceId } = scope;
    const connection = await deps.connections.findConnection('web', interviewRef(workspaceId));
    if (connection === null) throw new EaraError('not_found', 'No interview for this workspace');

    const founder = {
      name: (await deps.member(scope)).displayName,
      handles: [{ kind: 'email' as const, value: email.toLowerCase() }],
    };
    const said = {
      externalId: deps.ids.uuid(),
      sender: founder,
      at: deps.clock.now().toISOString(),
      text,
    };
    const message = interviewMessage('web', workspaceId, founder, question, said, last);
    return { connection, message };
  }

  return { status, answer, correct };
}

function statusOf(
  { state, canEdit, assistant }: InterviewView,
  sent: readonly InboundMessage[],
): InterviewStatus {
  return {
    step: state.step,
    questions: STEPS.map(({ topic, question, example }, step) => ({
      topic: topic.replace('{company}', () => assistant.company),
      question,
      example,
      answer: step < state.step ? (answersTo(question, sent).at(-1)?.text ?? null) : null,
    })),
    active: state.active,
    canAnswer: canEdit,
    firstQuestion: firstQuestion(state),
  };
}
