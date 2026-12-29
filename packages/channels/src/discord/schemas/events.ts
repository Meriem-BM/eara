import { z } from 'zod';
import { DiscordUser } from './user.ts';

export const Created = z.object({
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

export const ReactionAdded = z.object({
  user_id: z.string().min(1),
  channel_id: z.string().min(1),
  message_id: z.string().min(1),
  guild_id: z.string().optional(),
  emoji: z.object({ name: z.string().nullable() }),
});
