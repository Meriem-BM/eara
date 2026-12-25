import type { DiscordMessageJob, ReplyReactionJob } from '@eara/core';
import { z } from 'zod';
import { helpfulFrom, replyRef } from '../common/reaction.ts';
import { DiscordUser, nameOf, readableText } from './text.ts';

// A message the Gateway announced, as the worker queues it: who wrote what, where,
// and whether it called on Eara. Bots, Eara included, are never taken as anyone.

const Created = z.object({
  id: z.string().min(1),
  channel_id: z.string().min(1),
  guild_id: z.string().optional(),
  author: DiscordUser,
  content: z.string(),
  /** Whoever the text mentions. */
  mentions: z.array(DiscordUser).default([]),
  timestamp: z.string(),
  webhook_id: z.string().optional(),
});

/** The message to queue, or null for one that isn't a person's. */
export function discordMessageOf(data: unknown, botUserId: string): DiscordMessageJob | null {
  const created = Created.safeParse(data);
  if (!created.success) return null;
  const { id, channel_id, guild_id, author, content, mentions, timestamp, webhook_id } =
    created.data;
  if (author.bot === true || webhook_id !== undefined || author.id === botUserId) return null;
  const mention = `<@!?${botUserId}>`;
  const text = readableText(content.replace(new RegExp(mention, 'g'), ''), mentions).trim();
  if (text === '') return null;
  return {
    messageId: id,
    channelId: channel_id,
    guildId: guild_id ?? null,
    author: { id: author.id, name: nameOf(author) },
    text,
    at: new Date(timestamp).toISOString(),
    mentionsEara: new RegExp(mention).test(content),
  };
}

const ReactionAdded = z.object({
  user_id: z.string().min(1),
  channel_id: z.string().min(1),
  message_id: z.string().min(1),
  guild_id: z.string().optional(),
  emoji: z.object({ name: z.string().nullable() }),
});

/**
 * A 👍 or 👎 in a direct message, where all of Eara's answers go: there, only the person
 * it answered can react. Null for a server channel, the bot, or any other emoji.
 */
export function discordReactionOf(data: unknown, botUserId: string): ReplyReactionJob | null {
  const added = ReactionAdded.safeParse(data);
  if (!added.success) return null;
  const { user_id, channel_id, message_id, guild_id, emoji } = added.data;
  if (guild_id !== undefined || user_id === botUserId) return null;
  const helpful = helpfulFrom(emoji.name ?? '');
  if (helpful === null) return null;
  return {
    channel: 'discord',
    channelId: channel_id,
    ref: replyRef.discord(channel_id, message_id),
    helpful,
  };
}
