import type { TelegramReplyJob } from '@eara/core';
import type { TelegramChat } from '../common/types/telegram.ts';

export const REPLIES = {
  linkedPrivate:
    'Linked: this chat is yours. Ask me anything, like what did I promise Ana? What you send here stays between us.',
  linkedGroup:
    'Linked this group to Eara. I only see commands and messages that mention me, unless you make me an admin.',
  badCode: 'That link has expired or is not valid. Get a new one from Eara.',
  takenAccount: "This link can't be used with this Telegram account.",
  notLinked: 'This chat is not linked to Eara yet. Open the link from Eara to connect it.',
  askPrivately: 'Ask me in a private chat, so the answer stays yours.',
  askHow: 'Ask like this: /ask when is the offsite?',
  interviewPrivately: 'Let us do the interview in a private chat.',
  help: 'To connect, open the Telegram link on the Channels page in Eara. Once linked, just write to me here. Whoever hired me can introduce the company with /onboard.',
} as const;

export const reply = (chat: TelegramChat, text: string): TelegramReplyJob => ({
  chatId: chat.id,
  text,
});
