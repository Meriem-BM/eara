// Takes the private details out of what a real person wrote, as far as code can. A person still
// reads each one before it becomes a case.

const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/gu;
const LINK = /\bhttps?:\/\/\S+/giu;
/** Phone numbers, accounts, long amounts. */
const LONG_NUMBER = /\+?\d[\d\s().,-]{5,}\d/gu;

/** `names` is everyone and everything the company knows by name. */
export function anonymous(text: string, names: readonly string[]): string {
  const cleaned = text
    .replace(LINK, '[link]')
    .replace(EMAIL, '[email]')
    .replace(LONG_NUMBER, '[number]');
  // The longest first, so a full name goes before the first name inside it.
  const parts = names
    .flatMap((name) => [name, ...name.split(/\s+/u)])
    .filter((name) => name.length > 1);
  return [...new Set(parts)]
    .sort((a, b) => b.length - a.length)
    .reduce((masked, name) => masked.replace(wholeWord(name), '[name]'), cleaned);
}

const wholeWord = (name: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\p{L}\\p{N}])`,
    'giu',
  );
