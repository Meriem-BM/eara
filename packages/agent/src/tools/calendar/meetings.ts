import type { CalendarDay, CalendarMeeting } from '@eara/core';
import { z } from 'zod';
import { defineReadTool } from '../definition.ts';
import type { OutsideItem } from '../types/citable.ts';

// Reads the asker's own calendar. Only offered in a private chat, so nobody else sees their
// meetings.

export const listMeetingsTool = defineReadTool({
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
  run: async (ctx, { date }) => {
    const day: CalendarDay =
      ctx.calendar === null
        ? { status: 'not_connected' }
        : await ctx.calendar.meetingsOn(ctx.scope, date ?? null);
    return { receipts: itemsOf(day), data: { status: day.status } };
  },
});

/** A free day or a missing calendar is an item too, so the model can cite it. */
function itemsOf(day: CalendarDay): OutsideItem[] {
  if (day.status === 'not_connected') {
    return [item('status', 'No calendar is connected. The asker can connect one in Integrations.')];
  }
  if (day.status === 'revoked') {
    return [
      item('status', 'The calendar was disconnected. The asker can reconnect it in Integrations.'),
    ];
  }

  const { date, timezone, meetings } = day;
  if (meetings.length === 0) return [item(date, `${date}: no meetings on the asker's calendar.`)];
  return meetings.map((meeting, index) =>
    item(`${date}#${index}`, meetingText(meeting, date, timezone)),
  );
}

const item = (id: string, text: string): OutsideItem => ({ type: 'calendar', id, text });

/**
 * For example: "2026-12-08, 10:00 to 10:30: Pricing review, with Omar Said. The assistant is
 * invited."
 */
function meetingText(meeting: CalendarMeeting, date: string, timeZone: string): string {
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
  const at = (instant: string) => clock.format(new Date(instant));
  const when = meeting.allDay ? 'all day' : `${at(meeting.start)} to ${at(meeting.end)}`;
  const company = meeting.attendees.length === 0 ? '' : `, with ${meeting.attendees.join(', ')}`;
  const joining = meeting.assistantJoining ? ' The assistant is invited.' : '';
  return `${date}, ${when}: ${meeting.title}${company}.${joining}`;
}
