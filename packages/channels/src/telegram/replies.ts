import type { TelegramReplyJob } from '@eara/core';
import type { TelegramChat } from '../common/types/telegram.ts';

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

export const reply = (chat: TelegramChat, text: string): TelegramReplyJob => ({
  chatId: chat.id,
  text,
});
