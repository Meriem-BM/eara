import { type Connection, EaraError, type TelegramReplyJob } from '@eara/core';
import {
  answeredInterview,
  currentQuestion,
  questionText,
  startInterview,
} from '../onboarding/interview.ts';
import { INTERVIEW } from '../onboarding/questions.ts';
import { interviewMessage } from '../onboarding/store.ts';
import type { TelegramChat, TelegramMessage } from './events.ts';
import { connectReplies, ownerScope, REPLIES, reply } from './replies.ts';
import type { Handled, TelegramBotDeps } from './types.ts';

// The interview in the founder's 1:1 chat.

/** /onboard: starts it, or resumes it. */
export async function runInterview(
  deps: TelegramBotDeps,
  chat: TelegramChat,
): Promise<TelegramReplyJob> {
  const opened = await open(deps, chat);
  if ('refusal' in opened) return reply(chat, opened.refusal);
  const move = startInterview(opened.view);
  if (move.kind !== 'refuse') await deps.interview.save(opened.scope, move.next);
  return reply(chat, move.text);
}

/** /stop. */
export async function pauseInterview(
  deps: TelegramBotDeps,
  chat: TelegramChat,
): Promise<TelegramReplyJob> {
  const opened = await open(deps, chat);
  if ('refusal' in opened) return reply(chat, opened.refusal);
  const { scope, view } = opened;
  if (!view.state.active) return reply(chat, INTERVIEW.notRunning);
  await deps.interview.save(scope, { ...view.state, active: false });
  return reply(chat, INTERVIEW.paused);
}

async function open(deps: TelegramBotDeps, chat: TelegramChat) {
  if (!chat.private) return { refusal: REPLIES.interviewPrivately };
  const connection = await deps.connections.findConnection('telegram', chat.id);
  if (connection === null) return { refusal: connectReplies(deps.channelsUrl).notLinked };
  const scope = ownerScope(connection);
  return { scope, view: await deps.interview.load(scope) };
}

const ALREADY_STORED = new EaraError('conflict', 'This answer was already stored');

/**
 * While the founder is being interviewed, a message is their answer: company
 * knowledge, stored with the question it answers, and the next question follows. The
 * agent never sees it. Null when no interview is running here.
 */
export async function interviewAnswer(
  deps: TelegramBotDeps,
  connection: Connection,
  { chat, from, message }: TelegramMessage,
): Promise<Handled | null> {
  if (!chat.private) return null;
  const scope = ownerScope(connection);
  const { state, canEdit } = await deps.interview.load(scope);
  const question = state.active && canEdit ? currentQuestion(state) : null;
  if (question === null) return null;

  const move = answeredInterview(state);
  const answer = interviewMessage(
    'telegram',
    connection.workspaceId,
    from,
    question,
    message,
    move.kind === 'done',
  );
  try {
    await deps.interview.advance(scope, state, move.next, async () => {
      // Sent again after it was counted: it must not answer the next question too.
      if ((await deps.buffer(connection, answer)) === 'duplicate') throw ALREADY_STORED;
    });
  } catch (error) {
    if (error !== ALREADY_STORED) throw error;
    // This answer moved the interview to the question it is on now.
    return { stored: 'duplicate', reply: reply(chat, questionText(state.step)) };
  }
  return { stored: 'buffered', reply: reply(chat, move.text) };
}
