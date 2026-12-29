import { z } from 'zod';

export const Installed = z.object({
  access_token: z.string().min(1),
  bot_user_id: z.string().min(1),
  team: z.object({ id: z.string().min(1), name: z.string() }),
  authed_user: z.object({ id: z.string().min(1) }).optional(),
});

export const Revoked = z.object({});
