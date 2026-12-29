import {
  type AttendeeMatch,
  type BookedEvent,
  type CalendarAccount,
  type CalendarBooking,
  isEaraError,
  membersCalled,
  type Scope,
} from '@eara/core';
import type { CalendarBookingDeps, GoogleEvent } from './types/calendar.ts';

// Booking on a member's own Google Calendar. Who is invited comes from the members' own
// sign-in addresses. The operation's key becomes the event id, so it is made once.

/** Google event ids are base32hex: a UUID's hex digits, without its dashes, are one. */
const eventIdOf = (key: string): string => key.replaceAll('-', '');

type Access =
  { status: 'not_connected' | 'revoked' } | { status: 'active'; account: CalendarAccount };

export function createCalendarBooking(deps: CalendarBookingDeps): CalendarBooking {
  const access = async (scope: Scope): Promise<Access> => {
    const account = await deps.accounts.get(scope);
    if (account === null) return { status: 'not_connected' };
    if (account.status === 'revoked') return { status: 'revoked' };
    return { status: 'active', account };
  };

  return {
    access: async (scope) => {
      const reached = await access(scope);
      if (reached.status !== 'active') return reached.status;
      return reached.account.canWrite ? 'ok' : 'read_only';
    },

    attendees: async (scope, names): Promise<AttendeeMatch> => {
      const members = await deps.team.memberAddresses(scope);
      const match: AttendeeMatch = { found: [], unknown: [], ambiguous: [] };
      for (const name of names) {
        const [only, ...others] = membersCalled(members, name);
        if (only === undefined) match.unknown.push(name);
        else if (others.length > 0) match.ambiguous.push(name);
        else if (!match.found.some((found) => found.email === only.email)) {
          match.found.push({ name: only.name, email: only.email });
        }
      }
      return match;
    },

    book: async (scope, booking, key) => {
      const reached = await access(scope);
      if (reached.status !== 'active') return { status: reached.status };
      if (!reached.account.canWrite) return { status: 'read_only' };
      try {
        const token = await deps.google.accessToken(reached.account.refreshToken);
        const event = await deps.google.insertEvent(token, {
          id: eventIdOf(key),
          title: booking.title,
          start: booking.start,
          end: booking.end,
          attendees: booking.attendees.map((attendee) => attendee.email),
        });
        return { status: 'booked', event: bookedOf(event) };
      } catch (error) {
        if (!isEaraError(error) || error.code !== 'forbidden') throw error;
        await deps.accounts.markRevoked(scope);
        return { status: 'revoked' };
      }
    },

    findByKey: async (scope, key) => {
      const reached = await access(scope);
      // Disconnected: nothing Eara can see was made under the key any more.
      if (reached.status !== 'active') return null;
      const token = await deps.google.accessToken(reached.account.refreshToken);
      const event = await deps.google.eventById(token, eventIdOf(key));
      return event === null ? null : bookedOf(event);
    },

    timezone: async (scope) => (await deps.assistants.get(scope)).timezone,
  };
}

const bookedOf = (event: GoogleEvent): BookedEvent => ({
  id: event.id,
  start: event.start.toISOString(),
  end: event.end.toISOString(),
  attendees: event.attendees.map((attendee) => attendee.email),
});
