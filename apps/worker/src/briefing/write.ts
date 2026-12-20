import { logError } from '@eara/config';
import type { Assistant, CalendarDay, CalendarReader, Scope } from '@eara/core';
import { errorCode } from '../common/errors/code.ts';
import type { BriefingDeps } from '../common/types/briefing.ts';
import { before, DAY_MS, HOUR_MS, localTime } from '../common/utils/time.ts';
import { briefingText } from './text/briefing.ts';

/** Promises due this many days ahead are worth a mention. */
const DUE_SOON_DAYS = 2;

/** Looked up in the founder's own scope, so it holds only what they may see. */
export async function writeBriefing(
  deps: BriefingDeps,
  scope: Scope,
  localDate: string,
): Promise<string> {
  const assistant = await deps.assistants.get(scope);
  const now = deps.clock.now();
  const [person, calendar, facts] = await Promise.all([
    deps.read.member(scope),
    calendarOn(deps.calendar, scope, localDate),
    deps.read.briefingFacts(scope, {
      dueBy: new Date(Date.parse(localDate) + DUE_SOON_DAYS * DAY_MS),
      changedSince: lastBriefingTime(now, assistant),
    }),
  ]);
  return briefingText({
    person: person.displayName,
    assistant: { name: assistant.name, emailAddress: deps.assistantAddress },
    localDate,
    calendar,
    facts,
  });
}

/** A calendar that can't be read is said in the briefing; the rest of it still goes out. */
async function calendarOn(
  calendar: CalendarReader | null,
  scope: Scope,
  localDate: string,
): Promise<CalendarDay | 'failed'> {
  if (calendar === null) return { status: 'not_connected' };
  try {
    return await calendar.meetingsOn(scope, localDate);
  } catch (error) {
    logError('briefing calendar failed', {
      workspaceId: scope.workspaceId,
      error: errorCode(error),
    });
    return 'failed';
  }
}

/**
 * When yesterday's briefing was due, less up to an hour: a late briefing today still
 * covers everything since, and nothing falls between the two.
 */
function lastBriefingTime(
  now: Date,
  { timezone, briefingHour }: Pick<Assistant, 'timezone' | 'briefingHour'>,
): Date {
  const { hour } = localTime(now, timezone);
  const hoursLate = Math.max(0, hour - (briefingHour ?? hour));
  return before(now, DAY_MS + (hoursLate + 1) * HOUR_MS);
}
