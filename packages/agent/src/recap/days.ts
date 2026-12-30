import { DATE, dateKey } from '../follow-up/dates.ts';

const DAY_MS = 24 * 60 * 60_000;

const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';
const WITH_WEEKDAY = new RegExp(`\\b(${WEEKDAY}),?\\s+(?:the\\s+)?(${DATE.source})`, 'giu');

const weekdayOf = (day: Date) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' }).format(day);

/** "Friday, January 22", for a day like 2027-01-22. */
export const dayInWords = (day: string): string =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(day));

/** One key for a day like 2027-01-22, the same as for "January 22". */
export const keyOfDay = (day: string): string => day.split('-').slice(1).map(Number).join('-');

export const dateKeysIn = (text: string): Set<string> =>
  new Set([...text.matchAll(DATE)].map(([date]) => dateKey(date)));

/** Takes the weekday off each date, and says which were wrong for a meeting on that day. */
export function checkWeekdays(text: string, meetingAt: Date): { text: string; wrong: string[] } {
  const wrong: string[] = [];
  const without = text.replace(WITH_WEEKDAY, (_all, weekday: string, date: string) => {
    const right = weekdayOf(closest(dateKey(date), meetingAt));
    if (right.toLowerCase() !== weekday.toLowerCase()) {
      wrong.push(`${date} is a ${right}, not a ${weekday}.`);
    }
    return date;
  });
  return { text: without, wrong };
}

/** People leave out the year, and mean the day nearest to when they talk. */
function closest(key: string, meetingAt: Date): Date {
  const [month = 1, day = 1] = key.split('-').map(Number);
  const year = meetingAt.getUTCFullYear();
  const away = (date: Date) => Math.abs(date.getTime() - meetingAt.getTime()) / DAY_MS;
  return [year - 1, year + 1].reduce(
    (best, each) => {
      const date = new Date(Date.UTC(each, month - 1, day));
      return away(date) < away(best) ? date : best;
    },
    new Date(Date.UTC(year, month - 1, day)),
  );
}
