import { z } from 'zod';

export const DiscordUser = z.object({
  id: z.string().min(1),
  username: z.string(),
  global_name: z.string().nullish(),
  bot: z.boolean().optional(),
});

export type DiscordUser = z.infer<typeof DiscordUser>;
