import type { Scope } from '@eara/core';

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
