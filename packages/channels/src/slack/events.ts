import { z } from 'zod';
import type { SlackEvent } from '../common/types/slack.ts';

// What Slack posts to the webhook: the one-time URL check, or an event. Only what
// people write is kept; edits, joins and other bots' messages are not.

const Challenge = z.object({ type: z.literal('url_verification'), challenge: z.string() });

const Message = z.object({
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

const Callback = z.object({
  type: z.literal('event_callback'),
  team_id: z.string().min(1),
  event_id: z.string().min(1),
  event: z.unknown(),
});

/** A message to keep, the URL check to answer, or nothing for us. */
export function classifySlackEvent(body: unknown): SlackEvent {
  const challenge = Challenge.safeParse(body);
  if (challenge.success) return { kind: 'challenge', challenge: challenge.data.challenge };
  const callback = Callback.safeParse(body);
  if (!callback.success) return { kind: 'ignore' };
  const event = Message.safeParse(callback.data.event);
  if (!event.success) return { kind: 'ignore' };
  const { subtype, bot_id, user, text, channel, channel_type, ts, thread_ts } = event.data;
  if (subtype !== undefined || bot_id !== undefined || text.trim() === '')
    return { kind: 'ignore' };
  return {
    kind: 'message',
    eventId: callback.data.event_id,
    message: {
      teamId: callback.data.team_id,
      channel,
      channelType: channel_type,
      user,
      text: text.trim(),
      ts,
      threadTs: thread_ts ?? null,
    },
  };
}
