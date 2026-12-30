import type { BookedEvent, Booking, BookResult, CalendarBooking } from '@eara/core';
import { z } from 'zod';
import { dayAndTime, instantIn } from '../../utils/dates.ts';
import type { Wording } from '../../wording/wording.ts';
import { AskerError, defineActionTool } from '../definition.ts';
import type { ToolContext } from '../types/tool.ts';

// Books a meeting on the asker's own calendar, after they see the details and say yes. Only team
// members can be invited. Our id for the event means a retry never books twice.

/** The exact booking they say yes to: these people, at this moment. */
const BookingChange = z.object({
  title: z.string(),
  start: z.iso.datetime(),
  end: z.iso.datetime(),
  timezone: z.string(),
  attendees: z.array(z.object({ name: z.string(), email: z.string() })),
});
type BookingChange = z.infer<typeof BookingChange>;

export const bookMeetingTool = defineActionTool({
  name: 'book_meeting',
  description:
    "Books a meeting on the asker's own Google Calendar and invites team members to it. The asker is shown exactly what will be booked and says yes first. Check their day with list_meetings before you pick a time.",
  input: z.object({
    title: z.string().min(1).max(120).describe('What the meeting is called.'),
    date: z.iso.date().describe('The day (YYYY-MM-DD), in the workspace time zone.'),
    start: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .describe('When it starts (HH:MM, 24-hour), in the workspace time zone.'),
    minutes: z.number().int().min(15).max(240).default(30).describe('How long; 30 by default.'),
    attendees: z
      .array(z.string().min(1))
      .max(20)
      .default([])
      .describe('Team members to invite, by name. Only members can be invited.'),
  }),
  change: BookingChange,
  surfaces: ['chat'],
  approval: 'ask',

  prepare: async (ctx, asked) => {
    const { booking: words } = ctx.wording;
    const calendar = ctx.booking;
    if (calendar === null) return { refusal: words.notSetUp };
    const access = await calendar.access(ctx.scope);
    if (access !== 'ok') return { refusal: noAccess(words, access) };

    const { found, unknown, ambiguous } = await calendar.attendees(ctx.scope, asked.attendees);
    if (unknown[0] !== undefined) return { refusal: words.unknownPerson(unknown[0]) };
    if (ambiguous[0] !== undefined) return { refusal: words.whichPerson(ambiguous[0]) };

    const timezone = await calendar.timezone(ctx.scope);
    const start = instantIn(asked.date, asked.start, timezone);
    if (start === null) return { refusal: words.invalidTime };
    if (start <= ctx.now) return { refusal: words.timePassed };

    const change = {
      title: asked.title,
      start: start.toISOString(),
      end: new Date(start.getTime() + asked.minutes * 60_000).toISOString(),
      timezone,
      attendees: found,
    };
    const meeting = meetingWords(ctx.wording, change);
    return { description: words.propose(meeting, found.length > 0), change };
  },

  run: async (ctx, change, key) => {
    const { booking: words } = ctx.wording;
    const calendar = ctx.booking;
    if (calendar === null) throw new AskerError('forbidden', words.notSetUp);
    const booking: Booking = {
      title: change.title,
      start: new Date(change.start),
      end: new Date(change.end),
      attendees: change.attendees,
    };
    // The yes may come hours later.
    if (booking.start <= ctx.now) throw new AskerError('forbidden', words.timePassed);
    const gone = await whoLeft(calendar, ctx, booking);
    if (gone !== undefined) throw new AskerError('forbidden', words.unknownPerson(gone.name));

    const result = await calendar.book(ctx.scope, booking, key);
    if (result.status !== 'booked') {
      throw new AskerError('forbidden', noAccess(words, result.status));
    }
    if (!isAsAsked(result.event, booking, key)) throw new AskerError('conflict', words.notAsAsked);

    const text = words.booked(meetingWords(ctx.wording, change));
    return { receipts: [{ type: 'calendar', id: result.event.id, text }] };
  },
});

/** Why we can't use their calendar. */
const noAccess = (
  words: Wording['booking'],
  status: Exclude<BookResult['status'], 'booked'>,
): string => (status === 'read_only' ? words.reconnect : words.connect);

/** Only members can be invited, so check that nobody left the team since it was shown. */
async function whoLeft(calendar: CalendarBooking, ctx: ToolContext, { attendees }: Booking) {
  const emails = attendees.map(({ email }) => email);
  const { found } = await calendar.attendees(ctx.scope, emails);
  return attendees.find(({ email }) => !found.some((member) => member.email === email));
}

/** Checks that Google created the event we asked for, at the right time. */
const isAsAsked = (event: BookedEvent, { start, end }: Booking, key: string): boolean =>
  event.id === key.replaceAll('-', '') &&
  new Date(event.start).getTime() === start.getTime() &&
  new Date(event.end).getTime() === end.getTime();

/** For example: "Pricing review" on Wed 13 Jan, 15:00–15:30 (Europe/Paris), with Ana Silva */
function meetingWords({ booking, locale }: Wording, change: BookingChange): string {
  const { title, start, end, timezone, attendees } = change;
  const from = dayAndTime(new Date(start), timezone, locale);
  const to = dayAndTime(new Date(end), timezone, locale);
  return booking.meeting({
    title,
    day: from.day,
    from: from.time,
    to: to.time,
    timezone,
    people: attendees.map(({ name }) => name),
  });
}
