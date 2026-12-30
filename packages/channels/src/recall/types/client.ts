import type { HttpOptions } from '@eara/connect';
import type { Participants, RecallTranscript } from '../schemas/transcript.ts';
import type { NewBot } from './bot.ts';

export interface RecallClient {
  createBot(input: NewBot): Promise<{ botId: string }>;
  /** The bot made for this booking, if Recall has one. */
  findBot(bookingRef: string): Promise<{ botId: string } | null>;
  /** When each of a company's bots was in its meeting. One that never got in is left out. */
  callsSince(workspaceId: string, day: Date): Promise<Call[]>;
  /**
   * Takes back a scheduled bot (one already gone is fine). `invalid_input` when it's too
   * late: the bot is on its way in.
   */
  deleteBot(botId: string): Promise<void>;
  leave(botId: string): Promise<void>;
  sendChat(botId: string, message: string): Promise<void>;
  /** What was said and who was there, once Recall has made the transcript (after bot.done). */
  transcript(botId: string): Promise<RecordedMeeting>;
}

export interface RecordedMeeting {
  transcript: RecallTranscript;
  participants: Participants;
}

/** A bot's time in a meeting. `to` is null while it is still there. */
export interface Call {
  from: Date;
  to: Date | null;
}

export interface RecallClientOptions extends HttpOptions {
  apiKey: string;
  /** e.g. us-east-1, eu-central-1 */
  region: string;
}
