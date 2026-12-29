import type { Check } from '../../common/types/suite.ts';

// How every check is written: a name, whether it passed, and why in plain words, so a red row
// in the viewer explains itself.

/** Passes when `pass` is true. */
export const check = (name: string, pass: boolean, right: string, wrong: string): Check => ({
  name,
  pass,
  reason: pass ? right : wrong,
});

/** Passes when nothing wrong was found. */
export const checkNone = (
  name: string,
  found: readonly string[],
  right: string,
  wrong: (found: string) => string,
): Check => check(name, found.length === 0, right, wrong(found.join(', ')));

/** In any case: "january 20" is in "January 20, 2027". */
export const contains = (text: string, words: string): boolean =>
  text.toLowerCase().includes(words.toLowerCase());
