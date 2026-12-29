import { z } from 'zod';

/** GitHub refuses with a 200 and an `error`, so what was granted decides. */
export const Granted = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
  refresh_token: z.string().min(1),
});

export const Refused = z.object({ error: z.string() });

export const User = z.object({ login: z.string().min(1) });
