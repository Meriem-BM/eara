// Reads the numbers in English speech, where a transcript may say "forty-five" and a draft "45".

const ONES =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen';
const ONES_ORDINAL =
  'zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth';
const TENS = 'twenty thirty forty fifty sixty seventy eighty ninety';
const TENS_ORDINAL =
  'twentieth thirtieth fortieth fiftieth sixtieth seventieth eightieth ninetieth';

const valuesOf = (words: string, value: (index: number) => number) =>
  words.split(' ').map((word, index) => [word, value(index)] as const);
const ones = (index: number) => index;
const tens = (index: number) => (index + 2) * 10;

const ORDINALS = new Map([...valuesOf(ONES_ORDINAL, ones), ...valuesOf(TENS_ORDINAL, tens)]);
const VALUES = new Map([...valuesOf(ONES, ones), ...valuesOf(TENS, tens), ...ORDINALS]);
const SCALES = new Map([
  ['hundred', 100],
  ['thousand', 1_000],
  ['million', 1_000_000],
]);

const WORD = `(?:${[...VALUES.keys(), ...SCALES.keys()].join('|')})`;
const SPOKEN = new RegExp(`\\b${WORD}(?:(?:\\s+and\\s+|[\\s-]+)${WORD})*\\b`, 'giu');

/** Rewrites spoken numbers as digits: "forty-five days" as "45 days", "the twentieth" as "the 20th". */
export const withDigits = (text: string): string =>
  text.replace(SPOKEN, (spoken) => digitsOf(spoken.toLowerCase().split(/[\s-]+/u)));

/** Several numbers said in a row stay apart: "twenty sixteen" is 20 and 16. */
function digitsOf(words: readonly string[]): string {
  const numbers: string[] = [];
  let total = 0;
  let part: number | null = null;
  const finish = (ending = '') => {
    numbers.push(`${total + (part ?? 0)}${ending}`);
    total = 0;
    part = null;
  };

  for (const word of words) {
    const scale = SCALES.get(word);
    const value = VALUES.get(word);
    if (scale === 100) {
      part = (part ?? 1) * scale;
    } else if (scale !== undefined) {
      total += (part ?? 1) * scale;
      part = null;
    } else if (value !== undefined) {
      if (part !== null && !fitsAfter(part, value)) finish();
      part = (part ?? 0) + value;
      if (ORDINALS.has(word)) finish('th');
    }
  }
  if (part !== null || total > 0) finish();
  return numbers.join(' ');
}

/** "Twenty" can be followed by "six", and "three hundred" by anything under a hundred. */
const fitsAfter = (part: number, value: number): boolean =>
  part % 100 === 0 ? part > 0 : part % 10 === 0 && part % 100 >= 20 && value > 0 && value < 10;

/** Every number written in digits, so "4,000", "$4,000" and "4k" are the same. */
export function numbersIn(text: string): number[] {
  return [...text.matchAll(/(\d+(?:[.,]\d+)*)(k\b)?/giu)].map(([, digits = '', thousands]) => {
    const value = Number(digits.replaceAll(/,(?=\d{3})/gu, '').replace(',', '.'));
    return thousands === undefined ? value : value * 1_000;
  });
}
