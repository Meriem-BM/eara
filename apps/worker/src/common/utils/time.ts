export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export const before = (time: Date, ms: number): Date => new Date(time.getTime() - ms);
export const after = (time: Date, ms: number): Date => new Date(time.getTime() + ms);

/** The date (YYYY-MM-DD) and hour (0–23) on the wall clock in that timezone. */
export function localTime(now: Date, timeZone: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? '';
  return { date: `${part('year')}-${part('month')}-${part('day')}`, hour: Number(part('hour')) };
}

/** A day (YYYY-MM-DD) in words. */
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

/** Whether the work ended in that time. What hasn't goes on, and isn't waited for. */
export async function finishedWithin(work: Promise<unknown>, maxMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const tooLong = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), maxMs);
  });
  try {
    return await Promise.race([work.then(() => true), tooLong]);
  } finally {
    clearTimeout(timer);
  }
}
