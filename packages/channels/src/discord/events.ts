import type { DiscordMessageJob } from '@eara/core';
import { z } from 'zod';

// A message the Gateway announced, as the worker queues it: who wrote what, where,
// and whether it called on Eara. Bots, Eara included, are never taken as anyone.

const Created = z.object({
  id: z.string().min(1),
  channel_id: z.string().min(1),
  guild_id: z.string().optional(),
  author: z.object({
    id: z.string().min(1),
    username: z.string(),
    global_name: z.string().nullable().optional(),
    bot: z.boolean().optional(),
  }),
  content: z.string(),
  timestamp: z.string(),
  webhook_id: z.string().optional(),
});

/** The message to queue, or null for one that isn't a person's. */
export function discordMessageOf(data: unknown, botUserId: string): DiscordMessageJob | null {
  const created = Created.safeParse(data);
  if (!created.success) return null;
  const { id, channel_id, guild_id, author, content, timestamp, webhook_id } = created.data;
  if (author.bot === true || webhook_id !== undefined || author.id === botUserId) return null;
  const mention = `<@!?${botUserId}>`;
  const text = content.replace(new RegExp(mention, 'g'), '').trim();
  if (text === '') return null;
  return {
    messageId: id,
    channelId: channel_id,
    guildId: guild_id ?? null,
    author: { id: author.id, name: author.global_name || author.username },
    text,
    at: new Date(timestamp).toISOString(),
    mentionsEara: new RegExp(mention).test(content),
  };
}
