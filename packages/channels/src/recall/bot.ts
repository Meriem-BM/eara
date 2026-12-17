import type { MeetingToJoin, NewBot, VoiceConfig } from '../common/types/recall.ts';
import { signMeetingSession } from './session.ts';

/** The bot to send to a meeting, now or at `joinAt`. Its session is signed now; the meeting is dated from its start. */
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
    ...(joinAt === undefined ? {} : { joinAt }),
  };
}

const REALTIME_EVENTS = [
  'transcript.data',
  'transcript.partial_data',
  'participant_events.join',
  'participant_events.leave',
  'participant_events.speech_on',
  'participant_events.speech_off',
];

/** The bot as Recall's API asks for it. */
export const botRequest = (bot: NewBot) => ({
  meeting_url: bot.meetingUrl,
  bot_name: bot.botName,
  ...(bot.joinAt === undefined ? {} : { join_at: bot.joinAt.toISOString() }),
  metadata: bot.metadata,
  // The page runs voice detection and audio playback; the 2-core default stutters.
  variant: { google_meet: 'web_4_core', zoom: 'web_4_core', microsoft_teams: 'web_4_core' },
  output_media: { camera: { kind: 'webpage', config: { url: bot.outputMediaUrl } } },
  automatic_leave: { everyone_left_timeout: { timeout: 30 } },
  recording_config: {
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
