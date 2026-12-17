import type { BriefingFacts, CalendarDay, CalendarMeeting, RecordView } from '@eara/core';

// The briefing's words. Code lays out what was looked up, so nothing in it can be
// made up, and "nothing today" is only ever said when there was nothing.

/** The longest a section gets before it only counts the rest. */
const SECTION_ITEMS = 5;
const MAX_CONTENT = 200;
const MAX_NAMES = 3;

export interface BriefingInput {
  /** The display name of who is briefed. */
  person: string;
  assistant: { name: string; emailAddress: string | null };
  /** Their local day, YYYY-MM-DD. */
  localDate: string;
  /** Their calendar that day; 'failed' when it couldn't be read. */
  calendar: CalendarDay | 'failed';
  facts: BriefingFacts;
}

export function composeBriefing(input: BriefingInput): string {
  const { localDate, calendar, facts } = input;
  const byDueDay = [...facts.promises].sort((a, b) => dueDay(a).localeCompare(dueDay(b)));
  const sections = [
    section('Today', meetingLines(input)),
    section(
      'Late',
      byDueDay.filter((promise) => dueDay(promise) < localDate).map((p) => promised(p, localDate)),
    ),
    section(
      'Due soon',
      byDueDay.filter((promise) => dueDay(promise) >= localDate).map((p) => promised(p, localDate)),
    ),
    section(
      'Changed since yesterday',
      facts.changes.map(({ before, after }) => `${said(after)} (before: ${said(before)})`),
    ),
    section(
      'Not settled',
      facts.conflicts.map(({ a, b }) => `“${said(a)}” or “${said(b)}”?`),
    ),
    calendarProblem(calendar),
  ].filter((part) => part !== null);
  const firstName = input.person.split(' ')[0] ?? input.person;
  const day = dateText(localDate, { weekday: 'long', month: 'long', day: 'numeric' });
  return [
    `Hi ${firstName}, here's ${day}.`,
    ...(sections.length === 0 ? ['Nothing needs your attention today.'] : sections),
  ].join('\n\n');
}

function section(title: string, lines: readonly string[]): string | null {
  if (lines.length === 0) return null;
  const left = lines.length - SECTION_ITEMS;
  return [title, ...lines.slice(0, SECTION_ITEMS), ...(left > 0 ? [`and ${left} more`] : [])]
    .map((line, index) => (index === 0 ? line : `• ${line}`))
    .join('\n');
}

function calendarProblem(calendar: BriefingInput['calendar']): string | null {
  if (calendar === 'failed') return "I couldn't read your calendar, so your meetings aren't here.";
  if (calendar.status === 'revoked') {
    return 'Your calendar is disconnected. Connect it again in Channels to see your meetings here.';
  }
  return null;
}

function meetingLines({ calendar, person, assistant }: BriefingInput): string[] {
  if (calendar === 'failed' || calendar.status !== 'connected') return [];
  const ownNames = new Set([person, assistant.name, assistant.emailAddress]);
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: calendar.timezone,
    hour: '2-digit',
    minute: '2-digit',
  });
  const line = (meeting: CalendarMeeting) => {
    const when = meeting.allDay ? 'All day:' : clock.format(new Date(meeting.start));
    const others = meeting.attendees.filter((name) => !ownNames.has(name));
    const company = others.length === 0 ? '' : `, with ${nameList(others)}`;
    return `${when} ${short(meeting.title)}${company}${meeting.assistantJoining ? " (I'll be there)" : ''}`;
  };
  return [...calendar.meetings]
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start))
    .map(line);
}

/** "Omar, Lina and 2 others". */
function nameList(names: readonly string[]): string {
  const left = names.length - MAX_NAMES;
  const shown =
    left > 0 ? [...names.slice(0, MAX_NAMES), left === 1 ? '1 other' : `${left} others`] : names;
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(shown);
}

const dueDay = (promise: RecordView) => promise.attrs.dueDate ?? '';

function promised(promise: RecordView, today: string): string {
  const due = dueDay(promise);
  const tomorrow = new Date(Date.parse(today) + 24 * 60 * 60_000).toISOString().slice(0, 10);
  const when =
    due === today
      ? 'today'
      : due === tomorrow
        ? 'tomorrow'
        : dateText(due, {
            month: 'long',
            day: 'numeric',
            ...(due.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
          });
  return `${said(promise)} (due ${when})`;
}

const said = (record: RecordView) => short(record.content.replace(/\.$/, ''));

/** One line, cut when it's too long to scan. */
function short(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length <= MAX_CONTENT ? line : `${line.slice(0, MAX_CONTENT - 1).trimEnd()}…`;
}

const dateText = (day: string, format: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { ...format, timeZone: 'UTC' }).format(new Date(day));
