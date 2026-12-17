import {
  type Clock,
  type Connection,
  type ConnectionDirectory,
  EaraError,
  type InboundMessage,
  type InterviewState,
  type Scope,
  type TelegramReplyJob,
} from '@eara/core';
import {
  answeredInterview,
  currentQuestion,
  INTERVIEW,
  type InterviewView,
  startInterview,
} from '../interview/interview.ts';
import { verifyLinkCode } from './link-code.ts';
import { classifyUpdate, type TelegramChat, type TelegramEvent } from './route-update.ts';
import type { TelegramUpdate } from './update.ts';

/** What the bot needs from memory, passed in so this package never depends on it. */
export interface TelegramBotDeps {
  botUsername: string;
  linkSecret: string;
  clock: Clock;
  connections: ConnectionDirectory;
  link(
    scope: Scope,
    request: {
      channel: 'telegram';
      externalRef: string;
      identity: { kind: 'telegram'; value: string };
    },
  ): Promise<unknown>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  /** The onboarding interview's state, read and saved in the founder's scope. */
  interview: {
    load(scope: Scope): Promise<InterviewView>;
    save(scope: Scope, state: InterviewState): Promise<void>;
  };
}

export interface Handled {
  stored: 'buffered' | 'duplicate' | 'ignored';
  /**
   * What to send back, queued and sent after Telegram got its 200: fixed text, or a
   * question for the agent. Null when there is nothing to say.
   */
  reply: TelegramReplyJob | null;
}

export const REPLIES = {
  linkedPrivate:
    'Linked. What you send me here is remembered for you only. Ask with /ask, e.g. /ask what did I promise Ana?',
  linkedGroup:
    'Linked this group to Eara. I only see commands and messages that mention me, unless you make me an admin.',
  badCode: 'That link has expired or is not valid. Get a new one from Eara.',
  takenAccount: "This link can't be used with this Telegram account.",
  notLinked: 'This chat is not linked to Eara yet. Open the link from Eara to connect it.',
  askPrivately: 'Ask me in a private chat, so the answer stays yours.',
  askHow: 'Ask like this: /ask when is the offsite?',
  interviewPrivately: 'Let us do the interview in a private chat.',
  help: 'I remember what is said here and answer with /ask <question>. Whoever hired me can introduce the company with /onboard. To connect, open the link from Eara.',
} as const;

/**
 * Does now what must not be lost: stores the message, links a chat, moves the
 * interview on (Telegram retries until it gets a 200, so a failure here is retried).
 * Anything slow, like answering, is handed back as a reply to queue.
 */
export function createTelegramBot(deps: TelegramBotDeps) {
  const reply = (chat: TelegramChat, text: string): TelegramReplyJob => ({ chatId: chat.id, text });

  async function command(
    event: Extract<TelegramEvent, { kind: 'command' }>,
  ): Promise<TelegramReplyJob> {
    const { chat } = event;
    if (event.name === 'help' || (event.name === 'start' && event.arg === '')) {
      return reply(chat, REPLIES.help);
    }
    if (event.name === 'start' || event.name === 'link') {
      const subject = verifyLinkCode(event.arg, deps.linkSecret, deps.clock.now());
      if (subject === null) return reply(chat, REPLIES.badCode);
      const handle = event.from.handles[0];
      if (handle === undefined) return reply(chat, REPLIES.badCode);
      try {
        await deps.link(subject, {
          channel: 'telegram',
          externalRef: chat.id,
          identity: { kind: 'telegram', value: handle.value },
        });
      } catch (error) {
        // Only the expected refusal gets an answer; anything else is a real failure.
        if (error instanceof EaraError && error.code === 'conflict') {
          return reply(chat, REPLIES.takenAccount);
        }
        throw error;
      }
      return reply(chat, chat.private ? REPLIES.linkedPrivate : REPLIES.linkedGroup);
    }
    if (event.name === 'onboard' || event.name === 'stop') return interviewCommand(event);
    // ask. Only in a 1:1 chat: an answer draws on all the asker may see, and in a
    // group everyone would read it.
    if (!chat.private) return reply(chat, REPLIES.askPrivately);
    if (event.arg === '') return reply(chat, REPLIES.askHow);
    const connection = await deps.connections.findConnection('telegram', chat.id);
    if (connection === null) return reply(chat, REPLIES.notLinked);
    return {
      chatId: chat.id,
      ask: { scope: ownerScope(connection), text: event.arg, command: true },
    };
  }

  /** /onboard starts or resumes the interview; /stop pauses it. The founder's 1:1 chat only. */
  async function interviewCommand(
    event: Extract<TelegramEvent, { kind: 'command' }>,
  ): Promise<TelegramReplyJob> {
    const { chat } = event;
    if (!chat.private) return reply(chat, REPLIES.interviewPrivately);
    const connection = await deps.connections.findConnection('telegram', chat.id);
    if (connection === null) return reply(chat, REPLIES.notLinked);
    const scope = ownerScope(connection);
    const view = await deps.interview.load(scope);
    if (event.name === 'stop') {
      if (!view.state.active) return reply(chat, INTERVIEW.notRunning);
      await deps.interview.save(scope, { ...view.state, active: false });
      return reply(chat, INTERVIEW.paused);
    }
    const move = startInterview(view);
    if (move.kind !== 'refuse') await deps.interview.save(scope, move.next);
    return reply(chat, move.text);
  }

  /**
   * While the founder is being interviewed, a message is their answer: company
   * knowledge, stored with the question it answers, and the next question follows.
   * The agent never sees it.
   */
  async function interviewAnswer(
    connection: Connection,
    event: Extract<TelegramEvent, { kind: 'message' }>,
    view: InterviewView,
    question: string,
  ): Promise<Handled> {
    const stored = await deps.buffer(connection, {
      channel: 'telegram',
      threadExternalId: `interview:${connection.workspaceId}`,
      title: 'Company interview',
      audience: [event.from],
      sharedWithCompany: true,
      message: { ...event.message, text: `Q: ${question}\nA: ${event.message.text}` },
    });
    // A redelivered answer was already counted.
    if (stored !== 'buffered') return { stored, reply: null };
    const move = answeredInterview(view.state);
    await deps.interview.save(ownerScope(connection), move.next);
    return { stored, reply: reply(event.chat, move.text) };
  }

  return {
    handle: async (update: TelegramUpdate): Promise<Handled> => {
      const event = classifyUpdate(update, deps.botUsername);
      if (event.kind === 'ignore') return { stored: 'ignored', reply: null };
      if (event.kind === 'command') return { stored: 'ignored', reply: await command(event) };

      const connection = await deps.connections.findConnection('telegram', event.chat.id);
      if (connection === null) return { stored: 'ignored', reply: null };
      if (event.chat.private) {
        const view = await deps.interview.load(ownerScope(connection));
        const question = view.state.active && view.canEdit ? currentQuestion(view.state) : null;
        if (question !== null) return interviewAnswer(connection, event, view, question);
      }
      const stored = await deps.buffer(connection, {
        channel: 'telegram',
        threadExternalId: event.threadExternalId,
        title: event.title,
        // 1:1: the sender alone. A group shows only who writes, so its audience grows.
        audience: [event.from],
        ...(event.chat.private ? {} : { keepEarlierAudience: true }),
        message: event.message,
      });
      // A 1:1 chat is a conversation with Eara: a new message may be a question.
      // A redelivered one was already answered.
      if (!event.chat.private || stored !== 'buffered') return { stored, reply: null };
      return {
        stored,
        reply: {
          chatId: event.chat.id,
          ask: { scope: ownerScope(connection), text: event.message.text, command: false },
        },
      };
    },
  };
}

/** A linked chat speaks for the member who linked it. */
const ownerScope = (connection: Connection): Scope => ({
  workspaceId: connection.workspaceId,
  personId: connection.ownerId,
});
