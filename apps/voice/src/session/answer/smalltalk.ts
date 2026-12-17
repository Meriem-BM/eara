import { SMALL_TALK } from '../../common/constants/words.ts';

export function isSmallTalk(line: string): boolean {
  if (line.includes('?')) return false;
  const words = line
    .toLowerCase()
    .replace(/[^a-z'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return words.length > 0 && words.every((word) => SMALL_TALK.has(word));
}
