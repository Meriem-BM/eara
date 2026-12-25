// The date a mail client writes above a forwarded message, in the sender's language:
// "Mon, Nov 30, 2026 at 4:15 PM", "lun. 30 nov. 2026 à 16:15", "30. November 2026 um 16:15",
// "2026年11月30日 16:15". Month names come from the runtime's own locale data, not a list.

import { foldCase } from '@eara/core';

/** Languages whose month names are read. Any locale the runtime knows can be added. */
const LOCALES = [
  'en',
  'fr',
  'de',
  'es',
  'it',
  'pt',
  'nl',
  'sv',
  'da',
  'nb',
  'fi',
  'pl',
  'cs',
  'sk',
  'hu',
  'ro',
  'tr',
  'el',
  'ru',
  'uk',
  'bg',
  'ar',
  'he',
  'hi',
  'id',
  'ms',
  'vi',
  'th',
];

const MONTH_STYLES: ReadonlyArray<'long' | 'short'> = ['long', 'short'];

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

const TIME = /(?<!\d)(\d{1,2})[:h.](\d{2})(?::\d{2})?\s*([ap])?\.?\s*m?\b/iu;
/** Afternoon and morning, in the scripts that write it apart from the time ("下午4:15"). */
const PM = /下午|午後|오후|μ\.\s?μ\.|(?<!\p{L})م(?!\p{L})/u;
const AM = /上午|午前|오전|π\.\s?μ\.|(?<!\p{L})ص(?!\p{L})/u;
const YEAR = /(?<!\d)(\d{4})(?!\d)/u;
const CJK = /(\d{4})\s*[年년]\s*(\d{1,2})\s*[月월]\s*(\d{1,2})/u;

/**
 * A zone, when the date gives one in a form the runtime reads (+0100, GMT), is used. A local
 * time without one ("16:15", "16:15 MEZ") is read as UTC, so the result never depends on the
 * server's zone. Null when it can't be read: the caller has the forward's own time.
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
