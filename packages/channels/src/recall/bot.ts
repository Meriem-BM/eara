import type { Scope } from '@eara/core';
import { signMeetingSession } from './session.ts';

export interface NewBot {
  meetingUrl: string;
  botName: string;
  /** Our page the bot opens: it carries meeting audio to the voice agent and back. */
  outputMediaUrl: string;
  /** Where the bot streams live transcript and participant events. */
  realtimeUrl: string;
  /** Returned on every webhook about this bot. */
  metadata: Record<string, string>;
  /** Schedule it to join then, rather than now. */
  joinAt?: Date;
  /** Recall takes it out after this long, even when our own server is down. */
  maxMinutes: number;
}

export interface VoiceConfig {
  sessionSecret: string;
  /** How long a company's meetings may run in a day, all together. */
  dailyMinutes: number;
  voice: { pageUrl: string; realtimeUrl: string };
}

/** A meeting the assistant should join. */
export interface MeetingToJoin {
  scope: Scope;
  meetingUrl: string;
  botName: string;
  title: string;
  seriesKey?: string | undefined;
  joinAt?: Date;
  /** Names the booking, so its bot can be found again. */
  bookingRef?: string;
}

/**
 * The bot to send to a meeting, now or at `joinAt`. Its session is signed now, and the
 * meeting is dated from its start.
 */
export function meetingBot(config: VoiceConfig, meeting: MeetingToJoin, now: Date): NewBot {
  const { scope, meetingUrl, botName, title, seriesKey, joinAt, bookingRef } = meeting;
  const session = signMeetingSession(
    {
      workspaceId: scope.workspaceId,
      joinerId: scope.personId,
      title,
      seriesKey: seriesKey ?? null,
    },
    config.sessionSecret,
    now,
  );
  return {
    meetingUrl,
    botName,
    outputMediaUrl: `${config.voice.pageUrl}?session=${session}`,
    realtimeUrl: `${config.voice.realtimeUrl}?session=${session}`,
    metadata: {
      workspace_id: scope.workspaceId,
      joiner_id: scope.personId,
      title,
      ...(seriesKey === undefined ? {} : { series_key: seriesKey }),
      started_at: (joinAt ?? now).toISOString(),
      ...(bookingRef === undefined ? {} : { booking_ref: bookingRef }),
    },
    maxMinutes: config.dailyMinutes,
    ...(joinAt === undefined ? {} : { joinAt }),
  };
}

/**
 * How long Recall keeps a meeting's recording and transcript. The transcript is fetched as
 * soon as it's ready: the rest is time to notice a failure and try again.
 */
const KEEP_HOURS = 72;

const REALTIME_EVENTS = [
  'transcript.data',
  'transcript.partial_data',
  'participant_events.join',
  'participant_events.leave',
  'participant_events.speech_on',
  'participant_events.speech_off',
];

/** Posted in the meeting's chat when Eara comes in, so everyone knows what it is. */
const greeting = (name: string) =>
  `Hi, I'm ${name}, an AI. I'm recording this meeting and taking notes for the person who invited me. To ask me something, say "${name}" and your question out loud. The host can remove me at any time.`;

/** The bot as Recall's API asks for it. */
export const botRequest = (bot: NewBot) => ({
  meeting_url: bot.meetingUrl,
  bot_name: bot.botName,
  ...(bot.joinAt === undefined ? {} : { join_at: bot.joinAt.toISOString() }),
  metadata: bot.metadata,
  // The page runs voice detection and audio playback, and the 2-core default stutters.
  variant: { google_meet: 'web_4_core', zoom: 'web_4_core', microsoft_teams: 'web_4_core' },
  output_media: { camera: { kind: 'webpage', config: { url: bot.outputMediaUrl } } },
  // Pinned, or people who come later wouldn't see it.
  chat: { on_bot_join: { send_to: 'everyone', pin: true, message: greeting(bot.botName) } },
  automatic_leave: {
    everyone_left_timeout: { timeout: 30 },
    in_call_recording_timeout: bot.maxMinutes * 60,
  },
  recording_config: {
    // Without this, Recall keeps them forever.
    retention: { type: 'timed', hours: KEEP_HOURS },
    // Without this, Recall sends no join, leave or speech events.
    participant_events: {},
    // Accuracy mode delays live events by minutes: too late to talk.
    transcript: {
      provider: {
        // Low latency supports English only, and Recall refuses it unless that is said.
        recallai_streaming: { mode: 'prioritize_low_latency', language_code: 'en' },
      },
    },
    realtime_endpoints: [{ type: 'websocket', url: bot.realtimeUrl, events: REALTIME_EVENTS }],
  },
});
