import { DAY_MS } from './time.ts';

// Days are YYYY-MM-DD.

export const dateText = (day: string, format: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('en-US', { ...format, timeZone: 'UTC' }).format(new Date(day));

/** "today", "tomorrow", "March 14", or "March 14, 2027" in another year. */
export function dayName(day: string, today: string): string {
  if (day === today) return 'today';
  const tomorrow = new Date(Date.parse(today) + DAY_MS).toISOString().slice(0, 10);
  if (day === tomorrow) return 'tomorrow';
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return dateText(day, {
    month: 'long',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
