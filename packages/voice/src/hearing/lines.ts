import { foldCase, wordsOf } from '../common/text.ts';
import { ASKS, FILLER, LISTENING, SMALL_TALK } from './words.ts';

// What kind of line it is, whoever it is for.

/** Thanks, a greeting or a goodbye: answered without a search. */
export function isSmallTalk(line: string): boolean {
  // Any script's question mark (?, ？, ؟): a question is always looked up.
  if (/[?？؟\u037e]/u.test(line)) return false;
  // Words are kept whole, in any script: a word not listed means the line has a subject.
  const words = foldCase(line)
    .replace(/[^\p{L}\p{M}\p{N}'\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return words.length > 0 && words.every((word) => SMALL_TALK.has(word));
}

/** "Mm-hm", "right": heard, but nothing to answer. */
export const isFiller = (text: string): boolean => FILLER.test(text.trim());

/** "Mm-hm", but not "yes". */
export const isListening = (text: string): boolean => LISTENING.test(text.trim());

/** "What did we agree with them": asked, though not yet to anyone. */
export const isAsking = (text: string): boolean =>
  text.trim().endsWith('?') || ASKS.has(wordsOf(text)[0] ?? '');
