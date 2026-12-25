import { COLON, keywords, NOT_REMOVED, TRAILING, WORD_END, WORD_START } from '../keywords.ts';
import type { Detector, Finding } from '../types.ts';
import { IS_WORDS, PASSWORD_WORDS } from '../words.ts';

// The value only: "password: [removed: password]". A pin is 4 to 8 digits. With "is", and
// after "pwd", only a value with a digit or a symbol counts: "the password is expired."
// keeps its word, and "pwd: /home/sara" is a folder.
const PASSWORD = new RegExp(
  `${WORD_START}(${keywords(PASSWORD_WORDS)})${WORD_END}(${COLON}|\\s+(?:${keywords(IS_WORDS)})\\s+)(${NOT_REMOVED}[^\\s,;，、]+)`,
  'giu',
);
/** A digit, punctuation or a symbol; a letter of any script ("geändert") isn't one. */
const NOT_A_WORD = /[\p{N}\p{P}\p{S}_]/u;

function passwordOf(match: RegExpExecArray): Finding | null {
  const keyword = (match[1] ?? '').toLowerCase();
  const joiner = match[2] ?? '';
  const sentence = !/[:=：]/.test(joiner);
  // In a sentence, its full stop isn't part of the value; after a colon it may be.
  const value = sentence ? (match[3] ?? '').replace(TRAILING, '') : (match[3] ?? '');
  if (value === '') return null;
  if (keyword === 'pin' && !/^\d{4,8}$/.test(value)) return null;
  if ((keyword === 'pwd' || sentence) && !NOT_A_WORD.test(value)) return null;
  if (keyword === 'pwd' && /^[/~]/.test(value)) return null;
  const start = match.index + (match[1] ?? '').length + joiner.length;
  return { start, end: start + value.length, kind: 'password' };
}

/** "password: <value>", in any of the languages in words.ts. */
export const passwords: Detector = {
  name: 'passwords',
  find: (text) =>
    [...text.matchAll(PASSWORD)].flatMap((match) => {
      const found = passwordOf(match);
      return found === null ? [] : [found];
    }),
};
