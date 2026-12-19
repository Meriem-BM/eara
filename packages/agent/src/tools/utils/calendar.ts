import type { CalendarDay, CalendarMeeting } from '@eara/core';
import type { CalendarItem } from '../citable.ts';

/** Each meeting as an item to cite. A free day and a missing calendar are answers too. */
export function calendarItems(day: CalendarDay): CalendarItem[] {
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
