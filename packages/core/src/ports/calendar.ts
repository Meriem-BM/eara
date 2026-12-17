import type { Scope } from '../domain/conversation/people.ts';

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
  /** The asker's own meetings on a day (YYYY-MM-DD, the assistant's time zone); today when null. */
  meetingsOn(scope: Scope, date: string | null): Promise<CalendarDay>;
}
