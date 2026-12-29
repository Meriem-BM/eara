import { AM, CJK, LOCALES, MONTH_STYLES, PM, TIME, YEAR } from './constants/dates.ts';
// The date above a forwarded message, in the sender's language: "lun. 30 nov. 2026 à 16:15",
// "2026年11月30日 16:15". Month names come from the runtime's own locale data.

import { foldCase } from '@eara/core';

/** A month name as it is compared: folded, accents and a closing dot dropped ("déc." = "dec"). */
const fold = (text: string) => foldCase(text).replace(/\p{M}/gu, '').replace(/\.$/, '');

/**
 * Every long and short month name → its month (0–11), alone and as written inside a date
 * (Russian "ноябрь" alone, "30 ноября" in a date). A name two months share is dropped.
 */
const MONTHS: ReadonlyMap<string, number> = (() => {
  const seen = new Map<string, number>();
  const formats = LOCALES.flatMap((locale) =>
    MONTH_STYLES.flatMap((month) => [
      new Intl.DateTimeFormat(locale, { month, timeZone: 'UTC' }),
      new Intl.DateTimeFormat(locale, { day: 'numeric', month, timeZone: 'UTC' }),
    ]),
  );
  for (const format of formats) {
    for (let index = 0; index < 12; index += 1) {
      const parts = format.formatToParts(Date.UTC(2026, index, 15));
      const name = fold(parts.find((part) => part.type === 'month')?.value ?? '');
      const earlier = seen.get(name);
      if (name !== '') seen.set(name, earlier === undefined || earlier === index ? index : -1);
    }
  }
  return new Map([...seen].filter(([, index]) => index !== -1));
})();

/**
 * Read as UTC when it names no zone, so the result never depends on the server's. Null when it
 * can't be read.
 */
export function readDate(value: string): Date | null {
  if (/[+-]\d{4}\b|\bGMT\b|\bUTC\b|Z$/.test(value)) {
    const parsed = Date.parse(value);
    if (!Number.isNaN(parsed)) return new Date(parsed);
  }
  const day = dayOf(value);
  if (day === null) return null;
  const time = TIME.exec(value);
  const half = time?.[3]?.toLowerCase() ?? (PM.test(value) ? 'p' : AM.test(value) ? 'a' : null);
  const hour = Number(time?.[1] ?? 0) % (half === null ? 24 : 12);
  const hours = hour + (half === 'p' ? 12 : 0);
  return new Date(Date.UTC(day.year, day.month, day.day, hours, Number(time?.[2] ?? 0)));
}

function dayOf(value: string): { year: number; month: number; day: number } | null {
  const cjk = CJK.exec(value);
  if (cjk !== null) return { year: Number(cjk[1]), month: Number(cjk[2]) - 1, day: Number(cjk[3]) };
  const year = YEAR.exec(value);
  if (year === null) return null;
  // A weekday may look like a month ("mar." is Tuesday in French, March in English): the
  // month comes after it, so the last name that is a month counts.
  const words = value.split(/[^\p{L}\p{M}]+/u).map(fold);
  const month = words.map((word) => MONTHS.get(word)).findLast((index) => index !== undefined);
  if (month === undefined) return null;
  const rest = value.replace(TIME, ' ').replace(YEAR, ' ');
  const day = /(?<!\d)(\d{1,2})(?!\d)/u.exec(rest);
  return day === null ? null : { year: Number(year[1]), month, day: Number(day[1]) };
}
