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
  const words = message
    .toLowerCase()
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return PHRASES.has(words);
}
