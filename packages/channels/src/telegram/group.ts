import type { TelegramReplyJob } from '@eara/core';
import { REPLIES } from './constants/replies.ts';
import { connectReplies, ownerScope, reply } from './replies.ts';
import type { TelegramBotDeps } from './types/bot.ts';
import type { TelegramCommand } from './types/events.ts';

interface GroupQuestion extends Pick<TelegramCommand, 'chat' | 'from'> {
  text: string;
  /** The message as memory keeps it. */
  messageId?: string;
}

/**
 * A question asked in a group. An answer draws on all the asker may see and everyone there
 * would read it, so it goes to their own private chat.
 */
export async function askInGroup(
  deps: TelegramBotDeps,
  { chat, from, text, messageId }: GroupQuestion,
): Promise<TelegramReplyJob> {
  // Someone's private chat with a bot has the same id as they do.
  const privateChat = from.handles[0]?.value ?? '';
  const connection = await deps.connections.findConnection('telegram', privateChat);
  if (connection === null) return reply(chat, connectReplies(deps.channelsUrl).notLinkedInGroup);
  if (text === '') return reply(chat, REPLIES.askHow);
  return {
    chatId: privateChat,
    ask: {
      scope: ownerScope(connection),
      text,
      askedIn: chat.id,
      ...(messageId === undefined ? {} : { messageId }),
    },
  };
}
