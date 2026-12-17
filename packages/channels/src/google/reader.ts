import { type Assistant, type CalendarDay, type CalendarReader, isEaraError } from '@eara/core';
import type { CalendarReaderDeps, GoogleEvent } from '../common/types/google.ts';
import { localDate, zonedInstant } from '../common/utils/time-zone.ts';

type Meeting = Extract<CalendarDay, { status: 'connected' }>['meetings'][number];

/**
 * A member's day from their Google Calendar, read when they ask. The day is the
 * assistant's (its time zone); access Google refuses marks the connection revoked.
 */
export function createCalendarReader(deps: CalendarReaderDeps): CalendarReader {
  return {
    meetingsOn: async (scope, date): Promise<CalendarDay> => {
      const account = await deps.accounts.get(scope);
      if (account === null) return { status: 'not_connected' };
      if (account.status === 'revoked') return { status: 'revoked' };

      const assistant = await deps.assistants.get(scope);
      const { timezone } = assistant;
      const day = date ?? localDate(deps.clock.now(), timezone);
      const bounds = boundsOf(day, timezone);
      if (bounds === null) return { status: 'connected', date: day, timezone, meetings: [] };
      try {
        const token = await deps.google.accessToken(account.refreshToken);
        const events = await deps.google.events(token, bounds.from, bounds.to);
        const meetings = events.map((event) => toMeeting(event, account.email, assistant));
        return { status: 'connected', date: day, timezone, meetings };
      } catch (error) {
        if (!isEaraError(error) || error.code !== 'forbidden') throw error;
        await deps.accounts.markRevoked(scope);
        return { status: 'revoked' };
      }
    },
  };
}

/** The local midnights a day lies between; null when it isn't YYYY-MM-DD. */
function boundsOf(day: string, timeZone: string): { from: Date; to: Date } | null {
  const [, year, month, date] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) ?? [];
  if (year === undefined || month === undefined || date === undefined) return null;
  const midnight = (offset: number) =>
    zonedInstant(Date.UTC(Number(year), Number(month) - 1, Number(date) + offset), timeZone);
  return { from: midnight(0), to: midnight(1) };
}

/** The event as its owner sees it: who else is there. */
function toMeeting(event: GoogleEvent, ownEmail: string, assistant: Assistant): Meeting {
  return {
    start: event.start.toISOString(),
    end: event.end.toISOString(),
    allDay: event.allDay,
    title: event.title,
    attendees: event.attendees
      .filter((attendee) => attendee.email !== ownEmail.toLowerCase())
      .map((attendee) => attendee.name ?? attendee.email),
    assistantJoining:
      assistant.emailAddress !== null &&
      event.attendees.some((attendee) => attendee.email === assistant.emailAddress),
  };
}
