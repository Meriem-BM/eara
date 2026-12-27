import type { Connection, Scope, TelegramReplyJob } from '@eara/core';
import type { TelegramChat } from './events.ts';

export const REPLIES = {
  linkedGroup:
    'Linked this group to Eara. I only see commands and messages that mention me, unless you make me an admin.',
  takenAccount: "This link can't be used with this Telegram account.",
  askHow: 'Ask like this: /ask when is the offsite?',
  interviewPrivately: 'Let us do the interview in a private chat.',
} as const;

/** What sends someone to the Channels page: only the link there says whose chat this is. */
export const connectReplies = (channelsUrl: string) => ({
  notLinkedInGroup: `I don't know you yet. Connect Telegram here, then ask me again: ${channelsUrl}`,
  badCode: `That link has expired or isn't valid. Get a new one here: ${channelsUrl}`,
  notLinked: `I don't know whose chat this is yet. Connect Telegram here, and we can talk: ${channelsUrl}`,
  help: `Hi, I'm Eara! To connect this chat, open ${channelsUrl} and choose Telegram. Then just write to me here. Whoever hired me can introduce the company with /onboard.`,
});

export const reply = (chat: TelegramChat, text: string): TelegramReplyJob => ({
  chatId: chat.id,
  text,
});

/** A linked chat speaks for the member who linked it. */
export const ownerScope = (connection: Connection): Scope => ({
  workspaceId: connection.workspaceId,
  personId: connection.ownerId,
});
