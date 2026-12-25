import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ReplyReactionJob, SlackMessageJob } from '@eara/core';
import { z } from 'zod';
import { helpfulFrom, replyRef } from '../common/reaction.ts';

// What Slack posts to the webhook: the one-time URL check, or an event. Only what
// people write is kept, so edits, joins and other bots' messages are not.

/** What a Slack request to our webhook is. */
export type SlackEvent =
  | { kind: 'challenge'; challenge: string }
  | { kind: 'message'; eventId: string; message: SlackMessageJob }
  | { kind: 'reaction'; eventId: string; reaction: ReplyReactionJob }
  | { kind: 'ignore' };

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

/** What a person writes: a plain message, one with a file, or a thread reply also sent to the channel. */
const WRITTEN = new Set([undefined, 'file_share', 'thread_broadcast']);

/** Someone reacted to a message. Only a 👍 or 👎 on one of Eara's replies is feedback. */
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

const MAX_AGE_SECONDS = 5 * 60;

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
  if (!WRITTEN.has(subtype) || bot_id !== undefined || text.trim() === '') {
    return { kind: 'ignore' };
  }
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

/**
 * Slack signs each request with the app's signing secret: v0=HMAC-SHA256 of
 * "v0:<timestamp>:<body>". An old timestamp is refused, so a request seen once can't
 * be sent again later.
 */
export function slackSignatureValid(
  secret: string,
  request: { timestamp: string | undefined; signature: string | undefined; body: string },
  now: Date,
): boolean {
  const { timestamp, signature, body } = request;
  if (timestamp === undefined || signature === undefined || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) return false;
  const expected = Buffer.from(
    `v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${body}`).digest('hex')}`,
  );
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
