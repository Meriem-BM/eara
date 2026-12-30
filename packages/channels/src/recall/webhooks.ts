import { BotLeft, BotOf, type MeetingMetadata, TranscriptDone } from './schemas/events.ts';

const NOT_LET_IN = new Set([
  'call_ended_by_platform_waiting_room_timeout',
  'timeout_exceeded_waiting_room',
  'bot_kicked_from_waiting_room',
]);

/** Failures that can come once it is already in the meeting. The others keep it out. */
const ONCE_INSIDE = new Set([
  'bot_errored',
  'google_meet_watermark_kicked',
  'microsoft_teams_call_dropped',
]);

/** Which bot an event came from: needed to post in that meeting's chat. */
export function botIdOf(json: unknown): string | null {
  const parsed = BotOf.safeParse(json);
  return parsed.success ? parsed.data.data.bot.id : null;
}

/** The bot whose final transcript is ready, with its metadata, or null for any other event. */
export function transcriptReady(json: unknown): { botId: string; meeting: MeetingMetadata } | null {
  const parsed = TranscriptDone.safeParse(json);
  return parsed.success
    ? { botId: parsed.data.data.bot.id, meeting: parsed.data.data.bot.metadata }
    : null;
}

/** The bot that was in its meeting and left, however it ended. Null for any other event. */
export function leftMeeting(json: unknown): { botId: string; meeting: MeetingMetadata } | null {
  const parsed = BotLeft.safeParse(json);
  if (!parsed.success || neverGotIn(json) !== null) return null;
  const { bot } = parsed.data.data;
  return { botId: bot.id, meeting: bot.metadata };
}

/** The bot that never got into its meeting, and why. Null for any other event. */
export function neverGotIn(json: unknown): {
  botId: string;
  meeting: MeetingMetadata;
  reason: 'not_let_in' | 'could_not_join';
} | null {
  const parsed = BotLeft.safeParse(json);
  if (!parsed.success) return null;
  const { event, data } = parsed.data;
  const { sub_code: why } = data.data;
  const left = { botId: data.bot.id, meeting: data.bot.metadata };
  if (why !== null && NOT_LET_IN.has(why)) return { ...left, reason: 'not_let_in' };
  if (event !== 'bot.fatal' || why === null || ONCE_INSIDE.has(why)) return null;
  return { ...left, reason: 'could_not_join' };
}
