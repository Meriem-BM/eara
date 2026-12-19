import { z } from 'zod';
import type { SlackEvent } from '../common/types/slack.ts';
import { helpfulFrom, replyRef } from '../common/utils/reaction.ts';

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

/** Someone reacted to a message; only a 👍 or 👎 on one of Eara's replies is feedback. */
const Reaction = z.object({
  type: z.literal('reaction_added'),
  user: z.string().min(1),
  reaction: z.string().min(1),
  item: z.object({ type: z.literal('message'), channel: z.string().min(1), ts: z.string().min(1) }),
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
  const reaction = Reaction.safeParse(callback.data.event);
  if (reaction.success) return reactionEvent(callback.data, reaction.data);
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

function reactionEvent(
  callback: z.infer<typeof Callback>,
  { user, reaction, item }: z.infer<typeof Reaction>,
): SlackEvent {
  const helpful = helpfulFrom(reaction);
  if (helpful === null) return { kind: 'ignore' };
  const teamId = callback.team_id;
  return {
    kind: 'reaction',
    eventId: callback.event_id,
    reaction: {
      channel: 'slack',
      teamId,
      user,
      ref: replyRef.slack(teamId, item.channel, item.ts),
      helpful,
    },
  };
}
