import { foldCase } from '@eara/core';
import { SMALL_TALK } from '../../common/constants/words.ts';

export function isSmallTalk(line: string): boolean {
  // Any script's question mark (?, ？, ؟): a question always goes to memory.
  if (/[?？؟\u037e]/u.test(line)) return false;
  // Words are kept whole, in any script: a word not listed means the line has a subject.
  const words = foldCase(line)
    .replace(/[^\p{L}\p{M}\p{N}'\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return words.length > 0 && words.every((word) => SMALL_TALK.has(word));
}
