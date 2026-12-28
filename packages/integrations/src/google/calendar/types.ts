import type { HttpOptions } from '@eara/connect';
import type { AssistantStore, CalendarAccountStore, Clock, TeamStore } from '@eara/core';

export interface GoogleEvent {
  /** Google's event id. For one Eara made, its key without dashes. */
  id: string;
  start: Date;
  end: Date;
  /** A whole-day event: its times are the day's UTC bounds. */
  allDay: boolean;
  title: string;
  attendees: { name: string | null; email: string }[];
  iCalUid: string;
}

export interface GoogleClient {
  authUrl(state: string): string;
  /** The refresh token and the Google account's email, from the code Google sent back. */
  exchange(code: string): Promise<{ refreshToken: string; email: string; canWrite: boolean }>;
  /** A short-lived access token, or `forbidden` once the person revoked access. */
  accessToken(refreshToken: string): Promise<string>;
  revoke(refreshToken: string): Promise<void>;
  /**
   * The primary calendar's events starting in [from, to), and whole-day ones that cover any of it.
   * In start order, without declined ones.
   */
  events(accessToken: string, from: Date, to: Date): Promise<GoogleEvent[]>;
  /**
   * Adds an event to the primary calendar under `event.id`, inviting by address. Sent
   * once: an outcome nobody knows is `unavailable`, never tried again here.
   */
  insertEvent(accessToken: string, event: NewEvent): Promise<GoogleEvent>;
  /** The event with that id, or null when there is none. */
  eventById(accessToken: string, id: string): Promise<GoogleEvent | null>;
}

export interface NewEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  attendees: string[];
}

export interface GoogleClientOptions extends HttpOptions {
  clientId: string;
  clientSecret: string;
  /** Where Google sends the browser back: the web app's callback page. */
  redirectUrl: string;
}

export interface CalendarBookingDeps extends CalendarReaderDeps {
  team: Pick<TeamStore, 'memberAddresses'>;
}

export interface CalendarReaderDeps {
  accounts: CalendarAccountStore;
  assistants: AssistantStore;
  google: GoogleClient;
  clock: Clock;
  /** Eara's address: a meeting with it as a guest is one Eara joins. Null without email. */
  assistantAddress: string | null;
}
