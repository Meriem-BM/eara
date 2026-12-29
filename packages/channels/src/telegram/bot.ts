import type { Connection, TelegramReplyJob } from '@eara/core';
import { answerCommand } from './commands.ts';
import type { TelegramMessage } from './events.ts';
import { classifyUpdate } from './events.ts';
import { askInGroup } from './group.ts';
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
      if (!event.chat.private) return { stored: 'ignored', reply: await tagged(deps, event) };
      const { notLinked } = connectReplies(deps.channelsUrl);
      return { stored: 'ignored', reply: reply(event.chat, notLinked) };
    }
    return (
      (await interviewAnswer(deps, connection, event)) ?? (await remember(deps, connection, event))
    );
  },
});

/** In a group only a message that tags Eara gets a reply. */
async function tagged(
  deps: TelegramBotDeps,
  { asked, chat, from, message }: TelegramMessage,
): Promise<TelegramReplyJob | null> {
  if (asked === null) return null;
  return askInGroup(deps, { chat, from, text: asked, messageId: message.externalId });
}

/** Stores a message. In a 1:1 chat it gets an answer too, so it's handed back. */
async function remember(
  deps: TelegramBotDeps,
  connection: Connection,
  event: TelegramMessage,
): Promise<Handled> {
  const { chat, from, threadExternalId, title, message } = event;
  const stored = await deps.buffer(connection, {
    channel: 'telegram',
    threadExternalId,
    title,
    // 1:1: the sender alone. A group shows only who writes, so its audience grows.
    audience: [from],
    ...(chat.private ? {} : { keepEarlierAudience: true }),
    message,
  });
  // One sent again gets its reply too, since the first try may have failed before queueing it.
  // The queue takes one reply for each update.
  if (!chat.private) return { stored, reply: await tagged(deps, event) };
  const ask = {
    scope: ownerScope(connection),
    text: message.text,
    messageId: message.externalId,
  };
  return { stored, reply: { chatId: chat.id, ask } };
}
