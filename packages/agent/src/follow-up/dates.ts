// Finds the days a text names, however they are written.

const MONTHS = [
  'jan(?:uary)?',
  'feb(?:ruary)?',
  'mar(?:ch)?',
  'apr(?:il)?',
  'may',
  'june?',
  'july?',
  'aug(?:ust)?',
  'sep(?:t(?:ember)?)?',
  'oct(?:ober)?',
  'nov(?:ember)?',
  'dec(?:ember)?',
];
const MONTH = `(?:${MONTHS.join('|')})`;
/** Not the start of a longer number, as in "January 4,000". */
const DAY = '(?:3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)?(?![.,]?\\d)';
/** Only a short month has a dot. After a whole one, the dot ends the sentence. */
const SHORT_WITH_DOT = '(?:jan|feb|mar|apr|aug|sept?|oct|nov|dec)\\.';

/** "January 26", "Jan. 26th", "26 January" and "the 26th of January". */
export const DATE = new RegExp(
  `\\b(?:(?:${MONTH}(?:\\s+the)?|${SHORT_WITH_DOT})\\s+${DAY}|${DAY}\\s+(?:of\\s+)?${MONTH})\\b`,
  'giu',
);

/** Days without a number. "May" and "march" are left out, because they are ordinary words too. */
export const DAY_WORDS =
  /\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|april|june|july|august|september|october|november|december|tomorrow|tonight|yesterday|(?:next|this|last)\s+(?:week|month|quarter|year))\b/giu;

/** One key for every way to write the same date, like "1-26". */
export function dateKey(date: string): string {
  const name = /\p{L}{3,}/u.exec(date.replace(/\bthe\b/iu, ''))?.[0] ?? '';
  const month = MONTHS.findIndex((each) => new RegExp(`^${each}$`, 'iu').test(name)) + 1;
  return `${month}-${Number.parseInt(/\d+/u.exec(date)?.[0] ?? '', 10)}`;
}

/** "By the 20th", said in November, means that month or the next. */
export function keysOfBareDays(text: string, saidAt: Date): string[] {
  const month = saidAt.getUTCMonth() + 1;
  return [...text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)\b/giu)].flatMap(([, day]) => [
    `${month}-${Number(day)}`,
    `${(month % 12) + 1}-${Number(day)}`,
  ]);
}
