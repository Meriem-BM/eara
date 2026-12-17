import type { CalendarDay, CalendarMeeting } from '@eara/core';
import { z } from 'zod';
import { type CalendarItem, defineReadTool } from './kit.ts';

// The asker's own calendar, read live. Only in a private chat (see `privateOnly`): one
// person's meetings never reach a group, a thread or an email.

export const listMeetings = defineReadTool({
  name: 'list_meetings',
  description:
    'The asker\'s own meetings on one day, from their connected calendar: times, titles, who attends, and whether you (the assistant) are invited. For "my day", "what\'s on tomorrow", "when do I meet X". Only the asker\'s calendar; not anyone else\'s.',
  input: z.object({
    date: z.iso
      .date()
      .optional()
      .describe('The day (YYYY-MM-DD) in the workspace time zone; today when left out.'),
  }),
  surfaces: ['chat'],
  privateOnly: true,
  run: async (ctx, input) => {
    const day: CalendarDay =
      ctx.calendar === null
        ? { status: 'not_connected' }
        : await ctx.calendar.meetingsOn(ctx.scope, input.date ?? null);
    return { receipts: calendarItems(day), data: { status: day.status } };
  },
});

/** Each meeting as an item to cite. A free day and a missing calendar are answers too. */
function calendarItems(day: CalendarDay): CalendarItem[] {
  const item = (id: string, text: string): CalendarItem => ({ type: 'calendar', id, text });
  if (day.status === 'not_connected') {
    return [item('status', 'No calendar is connected. The asker can connect one in Channels.')];
  }
  if (day.status === 'revoked') {
    return [
      item('status', 'The calendar was disconnected. The asker can reconnect it in Channels.'),
    ];
  }
  if (day.meetings.length === 0) {
    return [item(day.date, `${day.date}: no meetings on the asker's calendar.`)];
  }
  return day.meetings.map((meeting, index) =>
    item(`${day.date}#${index}`, meetingText(meeting, day.date, day.timezone)),
  );
}

/** "2026-12-08, 10:00 to 10:30: Pricing review, with Omar Said. The assistant is invited." */
function meetingText(meeting: CalendarMeeting, date: string, timeZone: string): string {
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
  const at = (instant: string) => clock.format(new Date(instant));
  const when = meeting.allDay ? 'all day' : `${at(meeting.start)} to ${at(meeting.end)}`;
  const company = meeting.attendees.length === 0 ? '' : `, with ${meeting.attendees.join(', ')}`;
  const joining = meeting.assistantJoining ? ' The assistant is invited.' : '';
  return `${date}, ${when}: ${meeting.title}${company}.${joining}`;
}
