// Reads and writes days and times, for the model and for the people reading a reply.

/** The date in UTC, as YYYY-MM-DD. */
export const day = (date: Date): string => date.toISOString().slice(0, 10);

/** The first second of a YYYY-MM-DD day, in UTC. */
export const dayStart = (date: string): string => `${date}T00:00:00Z`;

/** The last second of a YYYY-MM-DD day, in UTC, so everything said that day is included. */
export const dayEnd = (date: string): string => `${date}T23:59:59Z`;

/** Whole minutes between the two times, never below zero. */
export const minutesBefore = (now: Date, at: Date): number =>
  Math.max(0, Math.round((now.getTime() - at.getTime()) / 60_000));

/** For example: "12 November 2026" or "12 novembre 2026", in UTC. */
export const longDay = (date: Date, locale: string): string =>
  new Intl.DateTimeFormat(locale, { timeZone: 'UTC', dateStyle: 'long' }).format(date);

/** For example: "Wed 13 Jan" or "mer. 13 janv.", and "15:00". */
export function dayAndTime(
  instant: Date,
  timeZone: string,
  locale: string,
): { day: string; time: string } {
  const dayFormat = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const timeFormat = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return {
    day: dayFormat.format(instant).replace(',', ''),
    time: timeFormat.format(instant),
  };
}

/** Turns a local date (YYYY-MM-DD) and time (HH:MM) into a UTC moment, or null when invalid. */
export function instantIn(date: string, time: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [year = 0, month = 0, dayOfMonth = 0] = date.split('-').map(Number);
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  const wall = Date.UTC(year, month - 1, dayOfMonth, hour, minute);

  // Do this twice, because the offset can be different right around a clock change.
  const first = wall - offsetAt(wall, timeZone);
  return new Date(wall - offsetAt(first, timeZone));
}

/** How far the zone is ahead of UTC at that moment, in milliseconds. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const part = (type: string) => Number(parts.find((each) => each.type === type)?.value);
  const local = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return local - instant;
}
