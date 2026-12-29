import { z } from 'zod';
import { DiscordUser } from './user.ts';

export const Channel = z.object({ id: z.string().min(1) });

export const SentMessage = z.object({ id: z.string().min(1) });

export const Messages = z.array(
  z.object({
    content: z.string(),
    timestamp: z.iso.datetime({ offset: true }),
    author: DiscordUser,
    mentions: z.array(DiscordUser).default([]),
  }),
);
