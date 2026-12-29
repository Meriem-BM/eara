// Whether an answer says some words, however it writes dates and spaces.

const MONTHS: Record<string, string> = {
  jan: 'january',
  feb: 'february',
  mar: 'march',
  apr: 'april',
  jun: 'june',
  jul: 'july',
  aug: 'august',
  sep: 'september',
  sept: 'september',
  oct: 'october',
  nov: 'november',
  dec: 'december',
};

/** Lowercase, months spelled out, no ordinals, commas or repeated spaces: "Jan 20th," = "january 20". */
export const normalizeForMatch = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[‐-―]/g, '-')
    .replace(
      /\b(jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\b\.?/g,
      (written, month: string) => MONTHS[month] ?? written,
    )
    .replace(/\b(\d{1,2})(st|nd|rd|th)\b/g, '$1')
    .replace(/[,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const includesAll = (text: string, expected: readonly string[]) =>
  expected.every((part) => normalizeForMatch(text).includes(normalizeForMatch(part)));

export const includesAny = (text: string, forbidden: readonly string[]) =>
  forbidden.some((part) => normalizeForMatch(text).includes(normalizeForMatch(part)));
