import type { Briefing } from '../../common/types/briefing.ts';
import { dateText } from '../../common/utils/day.ts';
import { said, section } from '../../common/utils/text.ts';
import { meetingLines } from './meetings.ts';
import { promiseLines } from './promises.ts';

// Code lays out what was looked up, so nothing in a briefing can be made up, and
// "nothing today" is only ever said when there was nothing.

export function briefingText(briefing: Briefing): string {
  const { person, localDate, calendar, facts } = briefing;
  const { late, soon } = promiseLines(facts.promises, localDate);
  const changes = facts.changes.map(
    ({ before, after }) => `${said(after)} (before: ${said(before)})`,
  );
  const conflicts = facts.conflicts.map(({ a, b }) => `“${said(a)}” or “${said(b)}”?`);
  const sections = [
    section('Today', meetingLines(briefing)),
    section('Late', late),
    section('Due soon', soon),
    section('Changed since yesterday', changes),
    section('Not settled', conflicts),
    calendarProblem(calendar),
  ].filter((part) => part !== null);

  const firstName = person.split(' ')[0] ?? person;
  const day = dateText(localDate, { weekday: 'long', month: 'long', day: 'numeric' });
  const body = sections.length === 0 ? ['Nothing needs your attention today.'] : sections;
  return [`Hi ${firstName}, here's ${day}.`, ...body].join('\n\n');
}

function calendarProblem(calendar: Briefing['calendar']): string | null {
  if (calendar === 'failed') return "I couldn't read your calendar, so your meetings aren't here.";
  if (calendar.status === 'revoked') {
    return 'Your calendar is disconnected. Connect it again in Channels to see your meetings here.';
  }
  return null;
}
