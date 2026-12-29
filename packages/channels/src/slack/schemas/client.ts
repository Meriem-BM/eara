import { z } from 'zod';

export const Ok = z.object({ ok: z.boolean() });

export const Posted = z.object({ ts: z.string().min(1).optional() });

export const UserInfo = z.object({
  user: z.object({
    name: z.string(),
    is_bot: z.boolean().optional(),
    profile: z.object({ real_name: z.string().optional(), email: z.string().optional() }),
  }),
});

export const ChannelInfo = z.object({ channel: z.object({ name: z.string().optional() }) });

export const Members = z.object({
  members: z.array(z.string()),
  response_metadata: z.object({ next_cursor: z.string().optional() }).optional(),
});

export const Opened = z.object({ channel: z.object({ id: z.string().min(1) }) });

export const Messages = z.object({
  messages: z.array(
    z.object({ user: z.string().optional(), text: z.string().default(''), ts: z.string() }),
  ),
  response_metadata: z.object({ next_cursor: z.string().optional() }).optional(),
});
