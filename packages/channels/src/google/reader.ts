import {
  type AssistantStore,
  type CalendarAccountStore,
  type CalendarDay,
  type CalendarReader,
  type Clock,
  isEaraError,
} from '@eara/core';
import type { GoogleClient } from './client.ts';

// A member's day from their Google Calendar, read when they ask. The day is the
// assistant's (its time zone); access Google refuses marks the connection revoked.

export interface CalendarReaderDeps {
  accounts: CalendarAccountStore;
  assistants: AssistantStore;
  google: GoogleClient;
  clock: Clock;
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The calendar date it is at `at` in `timeZone`, YYYY-MM-DD. */
function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** The offset of `timeZone` from UTC at `at`, in ms. */
function offsetMs(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const shown = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return shown - (at.getTime() - at.getMilliseconds());
}

/** Local midnight of that date in `timeZone`, as an instant. */
function midnight(year: number, month: number, day: number, timeZone: string): Date {
  const wall = Date.UTC(year, month - 1, day);
  // Twice: the offset at the guess can differ from the offset at the answer (DST).
  let instant = wall - offsetMs(new Date(wall), timeZone);
  instant = wall - offsetMs(new Date(instant), timeZone);
  return new Date(instant);
}

export function createCalendarReader(deps: CalendarReaderDeps): CalendarReader {
  return {
    meetingsOn: async (scope, date): Promise<CalendarDay> => {
      const account = await deps.accounts.get(scope);
      if (account === null) return { status: 'not_connected' };
      if (account.status === 'revoked') return { status: 'revoked' };
      const assistant = await deps.assistants.get(scope);
      const day = date ?? localDate(deps.clock.now(), assistant.timezone);
      const [, year, month, dayOfMonth] = DATE.exec(day) ?? [];
      if (year === undefined || month === undefined || dayOfMonth === undefined) {
        return { status: 'connected', date: day, timezone: assistant.timezone, meetings: [] };
      }
      const from = midnight(Number(year), Number(month), Number(dayOfMonth), assistant.timezone);
      const to = midnight(Number(year), Number(month), Number(dayOfMonth) + 1, assistant.timezone);
      try {
        const token = await deps.google.accessToken(account.refreshToken);
        const events = await deps.google.events(token, from, to);
        return {
          status: 'connected',
          date: day,
          timezone: assistant.timezone,
          meetings: events.map((event) => ({
            start: event.start.toISOString(),
            end: event.end.toISOString(),
            allDay: event.allDay,
            title: event.title,
            attendees: event.attendees
              .filter((attendee) => attendee.email !== account.email.toLowerCase())
              .map((attendee) => attendee.name ?? attendee.email),
            assistantJoining:
              assistant.emailAddress !== null &&
              event.attendees.some((attendee) => attendee.email === assistant.emailAddress),
          })),
        };
      } catch (error) {
        if (!isEaraError(error) || error.code !== 'forbidden') throw error;
        await deps.accounts.markRevoked(scope);
        return { status: 'revoked' };
      }
    },
  };
}
