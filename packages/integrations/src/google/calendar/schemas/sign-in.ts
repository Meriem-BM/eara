import { z } from 'zod';

export const Tokens = z.object({
  refresh_token: z.string().min(1),
  id_token: z.string().min(1),
  scope: z.string(),
});

export const Access = z.object({ access_token: z.string().min(1) });

export const Refusal = z.object({ error: z.string() });

export const IdClaims = z.object({ email: z.string().min(3) });
