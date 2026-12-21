import { plainWords } from '../utils/words.ts';

// The words that ask a stopped run to go on, decided by code: anything longer is a new
// message of its own.

const PHRASES = new Set([
  'try again',
  'please try again',
  'try again please',
  'retry',
  'again',
  'réessaie',
  'réessayez',
  'recommence',
  'encore',
]);

export function isTryAgain(message: string): boolean {
  return PHRASES.has(plainWords(message));
}
