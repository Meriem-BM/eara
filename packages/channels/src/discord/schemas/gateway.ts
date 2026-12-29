import { z } from 'zod';

export const Payload = z.object({
  op: z.number(),
  d: z.unknown(),
  s: z.number().nullable().optional(),
  t: z.string().nullable().optional(),
});

export const Hello = z.object({ heartbeat_interval: z.number().positive() });

export const Ready = z.object({ user: z.object({ id: z.string() }) });
