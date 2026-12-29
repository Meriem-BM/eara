import { z } from 'zod';

export const Challenge = z.object({ type: z.literal('url_verification'), challenge: z.string() });

export const Message = z.object({
  type: z.literal('message'),
  subtype: z.string().optional(),
  bot_id: z.string().optional(),
  user: z.string().min(1),
  text: z.string(),
  channel: z.string().min(1),
  channel_type: z.enum(['im', 'channel', 'group', 'mpim']),
  ts: z.string().min(1),
  thread_ts: z.string().optional(),
});

/** Someone reacted to a message. Only a 👍 or 👎 on one of Eara's replies is feedback. */
export const Reaction = z.object({
  type: z.literal('reaction_added'),
  user: z.string().min(1),
  reaction: z.string().min(1),
  item: z.object({ type: z.literal('message'), channel: z.string().min(1), ts: z.string().min(1) }),
});

export const Callback = z.object({
  type: z.literal('event_callback'),
  team_id: z.string().min(1),
  event_id: z.string().min(1),
  event: z.unknown(),
});
