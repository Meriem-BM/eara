import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ReplyReactionJob, SlackMessageJob } from '@eara/core';
import type { z } from 'zod';
import { helpfulFrom, replyRef } from '../common/reactions.ts';
import { Callback, Challenge, Message, Reaction } from './schemas/webhook.ts';

// What Slack posts to the webhook: the one-time URL check, or an event. Only what
// people write is kept, so edits, joins and other bots' messages are not.

/** What a Slack request to our webhook is. */
type SlackEvent =
  | { kind: 'challenge'; challenge: string }
  | { kind: 'message'; eventId: string; message: SlackMessageJob }
  | { kind: 'reaction'; eventId: string; reaction: ReplyReactionJob }
  | { kind: 'ignore' };

/** What a person writes: a plain message, one with a file, or a thread reply also sent to the channel. */
const WRITTEN = new Set([undefined, 'file_share', 'thread_broadcast']);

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
 * Slack signs "v0:<timestamp>:<body>" with the app's secret. An old timestamp is refused, so a
 * request can't be sent again later.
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
