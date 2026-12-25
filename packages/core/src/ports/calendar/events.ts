import type { Scope } from '../../domain/conversation/people.ts';

// A member's own calendar, read live when they ask: nothing in it is stored.

export interface CalendarMeeting {
  /** ISO instants. */
  start: string;
  end: string;
  allDay: boolean;
  title: string;
  /** Everyone but the asker: names as the calendar gives them, else addresses. */
  attendees: string[];
  /** The assistant is invited, so it will join. */
  assistantJoining: boolean;
}

export type CalendarDay =
  | { status: 'not_connected' }
  | { status: 'revoked' }
  | { status: 'connected'; date: string; timezone: string; meetings: CalendarMeeting[] };

export interface CalendarReader {
  /** The asker's own meetings on a day (YYYY-MM-DD, the assistant's time zone). Today when null. */
  meetingsOn(scope: Scope, date: string | null): Promise<CalendarDay>;
}

/** A meeting to put on the asker's own calendar. */
export interface Booking {
  title: string;
  start: Date;
  end: Date;
  /** Members, each by their sign-in address. */
  attendees: { name: string; email: string }[];
}

/** What the calendar holds after booking: compared with what was asked. */
export interface BookedEvent {
  id: string;
  /** ISO instants. */
  start: string;
  end: string;
  /** Addresses invited. */
  attendees: string[];
}

export type BookResult =
  | { status: 'booked'; event: BookedEvent }
  /** Connected before booking was possible, or reading only: they reconnect once. */
  | { status: 'not_connected' | 'read_only' | 'revoked' };

/** Members named in words, matched to their sign-in addresses. */
export interface AttendeeMatch {
  found: { name: string; email: string }[];
  /** Names that match no member. */
  unknown: string[];
  /** Names that match more than one. */
  ambiguous: string[];
}

/** Adding to the asker's own calendar, once per key. */
export interface CalendarBooking {
  /** Whether the asker's calendar can take a booking now. */
  access(scope: Scope): Promise<'ok' | 'not_connected' | 'read_only' | 'revoked'>;
  /** Each is a member's name or sign-in address. */
  attendees(scope: Scope, names: readonly string[]): Promise<AttendeeMatch>;
  /** The key makes it once: booking again under it returns the event already made. */
  book(scope: Scope, booking: Booking, key: string): Promise<BookResult>;
  /** The event made under that key, or null when none was. */
  findByKey(scope: Scope, key: string): Promise<BookedEvent | null>;
  /** The time zone meetings are booked in: the assistant's. */
  timezone(scope: Scope): Promise<string>;
}
