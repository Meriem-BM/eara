import type { ReplyReactionJob } from '@eara/core';
import { helpfulFrom, replyRef } from '../common/utils/reaction.ts';
import type { TelegramUpdate } from './update.ts';

/**
 * A 👍 or 👎 someone put on a message in a private chat, where all of Eara's answers go;
 * null for anything else. Taking a reaction away says nothing.
 */
export function telegramReaction(update: TelegramUpdate): ReplyReactionJob | null {
  const reaction = update.message_reaction;
  if (reaction === undefined || reaction.chat.type !== 'private') return null;
  const verdicts = reaction.new_reaction.map((given) => helpfulFrom(given.emoji ?? ''));
  const helpful = verdicts.find((verdict) => verdict !== null);
  if (helpful === undefined || helpful === null) return null;
  const chatId = String(reaction.chat.id);
  return {
    channel: 'telegram',
    chatId,
    ref: replyRef.telegram(chatId, String(reaction.message_id)),
    helpful,
  };
}
