import type { RecallClient, VoiceConfig } from '@eara/channels';
import type {
  AssistantStore,
  Clock,
  MeetingBotStore,
  MeetingInviteDirectory,
  Scope,
} from '@eara/core';

export interface UpcomingMeeting {
  start: Date;
  title: string;
  link: string;
}

/** One invitation, and its meetings that need a bot now. */
export interface Booking {
  inviteId: string;
  /** Who invited the assistant: everything is done in their name. */
  scope: Scope;
  meetings: UpcomingMeeting[];
  now: Date;
}

export interface Bookings {
  booked: number;
  removed: number;
}

export interface BookingDeps extends VoiceConfig {
  invites: MeetingInviteDirectory;
  bots: MeetingBotStore;
  assistants: AssistantStore;
  recall: RecallClient;
  clock: Clock;
}
