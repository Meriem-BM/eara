import type { CalendarMeeting } from '@eara/core';
import type { Briefing } from '../../common/types/briefing.ts';
import { nameList, short } from '../../common/utils/text.ts';

/** "14:00 Pricing sync, with Omar and Lina (I'll be there)", all-day ones first. */
export function meetingLines({ calendar, person, assistant }: Briefing): string[] {
  if (calendar === 'failed' || calendar.status !== 'connected') return [];
  const themselves = new Set([person, assistant.name, assistant.emailAddress]);
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: calendar.timezone,
    hour: '2-digit',
    minute: '2-digit',
  });

  const line = (meeting: CalendarMeeting) => {
    const when = meeting.allDay ? 'All day:' : clock.format(new Date(meeting.start));
    const others = meeting.attendees.filter((name) => !themselves.has(name));
    const company = others.length === 0 ? '' : `, with ${nameList(others)}`;
    const joining = meeting.assistantJoining ? " (I'll be there)" : '';
    return `${when} ${short(meeting.title)}${company}${joining}`;
  };
  return [...calendar.meetings]
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))
    .map(line);
}
