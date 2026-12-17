import type { Scope } from '@eara/core';
import type { RecallTranscript } from '../../recall/schemas.ts';
import type { HttpOptions } from './http.ts';

export interface RecallClient {
  createBot(input: NewBot): Promise<{ botId: string }>;
  /** The bot made for this booking, if Recall has one. */
  findBot(bookingRef: string): Promise<{ botId: string } | null>;
  /**
   * Takes back a scheduled bot; one already gone is fine. `invalid_input` when it's too
   * late: the bot is on its way in.
   */
  deleteBot(botId: string): Promise<void>;
  leave(botId: string): Promise<void>;
  sendChat(botId: string, message: string): Promise<void>;
  /** The final transcript, once Recall has made it (after bot.done). */
  transcript(botId: string): Promise<RecallTranscript>;
}

export interface RecallClientOptions extends HttpOptions {
  apiKey: string;
  /** e.g. us-east-1, eu-central-1 */
  region: string;
}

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
}

export interface VoiceConfig {
  sessionSecret: string;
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

/** What a finished meeting's transcript doesn't say itself. */
export interface MeetingMeta {
  title: string;
  startedAt: Date;
  seriesKey: string | null;
  /** From the calendar invite, when there is one: emails match people best. */
  invitees: { name: string; email?: string }[];
}

/** What the voice session needs from Recall, in its own terms. */
export type RoomEvent =
  | { kind: 'joined' | 'left'; participant: { id: string; name: string; email: string | null } }
  | { kind: 'speech'; participantId: string; speaking: boolean; at: Date }
  | {
      kind: 'line';
      participantId: string;
      speaker: string;
      text: string;
      /** Seconds from the start of the recording: live words carry no clock time. */
      startSeconds: number;
      final: boolean;
    };
