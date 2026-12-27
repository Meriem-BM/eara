import type { Connection } from '@eara/core';
import { answerCommand } from './commands.ts';
import type { TelegramMessage } from './events.ts';
import { classifyUpdate } from './events.ts';
import { interviewAnswer } from './interview.ts';
import { connectReplies, ownerScope, reply } from './replies.ts';
import type { Handled, TelegramBotDeps } from './types.ts';
import type { TelegramUpdate } from './update.ts';

const IGNORED: Handled = { stored: 'ignored', reply: null };

/**
 * Does now what must not be lost: stores the message, links a chat, moves the
 * interview on (Telegram retries until it gets a 200, so a failure here is retried).
 * Anything slow, like answering, is handed back as a reply to queue.
 */
export const createTelegramBot = (deps: TelegramBotDeps) => ({
  handle: async (update: TelegramUpdate): Promise<Handled> => {
    const event = classifyUpdate(update, deps.botUsername);
    if (event.kind === 'ignore') return IGNORED;
    if (event.kind === 'command') {
      return { stored: 'ignored', reply: await answerCommand(deps, event) };
    }
    const connection = await deps.connections.findConnection('telegram', event.chat.id);
    if (connection === null) {
      // In a group nobody was asking Eara.
      if (!event.chat.private) return IGNORED;
      const { notLinked } = connectReplies(deps.channelsUrl);
      return { stored: 'ignored', reply: reply(event.chat, notLinked) };
    }
    return (
      (await interviewAnswer(deps, connection, event)) ?? (await remember(deps, connection, event))
    );
  },
});

/** Stores a message. In a 1:1 chat with Eara it may be a question too, so it's handed back. */
async function remember(
  deps: TelegramBotDeps,
  connection: Connection,
  { chat, from, threadExternalId, title, message }: TelegramMessage,
): Promise<Handled> {
  const stored = await deps.buffer(connection, {
    channel: 'telegram',
    threadExternalId,
    title,
    // 1:1: the sender alone. A group shows only who writes, so its audience grows.
    audience: [from],
    ...(chat.private ? {} : { keepEarlierAudience: true }),
    message,
  });
  // A redelivered message was already answered.
  if (!chat.private || stored !== 'buffered') return { stored, reply: null };
  const ask = {
    scope: ownerScope(connection),
    text: message.text,
    command: false,
    messageId: message.externalId,
  };
  return { stored, reply: { chatId: chat.id, ask } };
}
