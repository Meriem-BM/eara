import { type Booking, type CalendarBooking, EaraError } from '@eara/core';
import { z } from 'zod';
import { defineActionTool, type ToolContext } from '../definition.ts';
import { dayAndTime, instantIn } from '../utils/time.ts';

// Books a meeting on the asker's own calendar, inviting members only, by their sign-in
// addresses. The asker says yes to the exact words `describe` gives; Google gets the
// operation's key as the event's id, so a retry finds the event instead of making another.

const input = z.object({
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
});

type Input = z.infer<typeof input>;

/** The booking the input asks for, or why it can't be made. */
type Planned = { ok: true; booking: Booking; timezone: string } | { ok: false; reason: string };

const ACCESS_REFUSALS = {
  not_connected: 'Connect your Google Calendar first, from the Channels page.',
  revoked: 'Connect your Google Calendar first, from the Channels page.',
  read_only: 'Reconnect your calendar so I can add events to it.',
};

async function plan(ctx: ToolContext, asked: Input): Promise<Planned> {
  const calendar = ctx.booking;
  if (calendar === null) return { ok: false, reason: "Calendars aren't set up." };
  const access = await calendar.access(ctx.scope);
  if (access !== 'ok') return { ok: false, reason: ACCESS_REFUSALS[access] };
  const matched = await calendar.attendees(ctx.scope, asked.attendees);
  const [unknown] = matched.unknown;
  if (unknown !== undefined) {
    return {
      ok: false,
      reason: `Who is ${unknown}? I can only invite members of the team, by name.`,
    };
  }
  const [ambiguous] = matched.ambiguous;
  if (ambiguous !== undefined) {
    return {
      ok: false,
      reason: `Which ${ambiguous}? More than one member has that name: give their full name.`,
    };
  }
  const timezone = await calendar.timezone(ctx.scope);
  const start = instantIn(asked.date, asked.start, timezone);
  if (start === null) return { ok: false, reason: 'That date or time is not valid.' };
  if (start.getTime() <= ctx.now.getTime()) return { ok: false, reason: 'That time has passed.' };
  const end = new Date(start.getTime() + asked.minutes * 60_000);
  return {
    ok: true,
    timezone,
    booking: { title: asked.title, start, end, attendees: matched.found },
  };
}

/** "Pricing review" on Wed 13 Jan, 15:00–15:30 (Europe/Paris), with Ana Silva */
function meetingWords(booking: Booking, timezone: string): string {
  const from = dayAndTime(booking.start, timezone);
  const to = dayAndTime(booking.end, timezone);
  const people =
    booking.attendees.length === 0
      ? 'no one else'
      : booking.attendees.map((attendee) => attendee.name).join(', ');
  return `"${booking.title}" on ${from.day}, ${from.time}–${to.time} (${timezone}), with ${people}`;
}

async function planned(ctx: ToolContext, asked: Input) {
  const result = await plan(ctx, asked);
  if (!result.ok) throw new EaraError('forbidden', result.reason);
  return result;
}

export const bookMeetingTool = defineActionTool({
  name: 'book_meeting',
  description:
    "Books a meeting on the asker's own Google Calendar and invites team members to it. The asker is shown exactly what will be booked and says yes first. Check their day with list_meetings before you pick a time.",
  input,
  surfaces: ['chat'],
  approval: 'ask',
  authorize: async (ctx, asked) => {
    const result = await plan(ctx, asked);
    return result.ok ? null : result.reason;
  },
  describe: async (ctx, asked) => {
    const { booking, timezone } = await planned(ctx, asked);
    return `Book ${meetingWords(booking, timezone)}, on your Google Calendar; they get an invitation.`;
  },
  run: async (ctx, asked, key) => {
    const { booking, timezone } = await planned(ctx, asked);
    const calendar: CalendarBooking | null = ctx.booking;
    if (calendar === null) throw new EaraError('forbidden', "Calendars aren't set up.");
    const result = await calendar.book(ctx.scope, booking, key);
    if (result.status !== 'booked') {
      throw new EaraError('forbidden', ACCESS_REFUSALS[result.status]);
    }
    const { event } = result;
    // What came back is checked, not trusted: the event made under this key, at this time.
    const asAsked =
      event.id === key.replaceAll('-', '') &&
      new Date(event.start).getTime() === booking.start.getTime() &&
      new Date(event.end).getTime() === booking.end.getTime();
    if (!asAsked) {
      throw new EaraError(
        'conflict',
        'Something was added, but not as asked: check your calendar.',
      );
    }
    return {
      receipts: [
        { type: 'calendar', id: event.id, text: `Booked ${meetingWords(booking, timezone)}.` },
      ],
    };
  },
});
