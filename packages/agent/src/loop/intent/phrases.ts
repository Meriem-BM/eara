// Common ways to say yes, no or "try again". Keep these lists short, because a small model
// reads every other wording and language.

export const YES = new Set([
  'yes',
  'y',
  'yep',
  'yeah',
  'ok',
  'okay',
  'sure',
  'confirm',
  '👍',
  'oui',
]);
export const NO = new Set(['no', 'n', 'nope', 'cancel', "don't", 'stop', '👎', 'non', 'annule']);

/** Yes or no in more than one word. */
export const PHRASES: Readonly<Record<string, 'yes' | 'no'>> = {
  'go ahead': 'yes',
  'go for it': 'yes',
  'do it': 'yes',
  'book it': 'yes',
  'sounds good': 'yes',
  'vas-y': 'yes',
  "d'accord": 'yes',
  'not now': 'no',
};

/** Polite words we ignore, as in "yes please" or "no thanks". */
export const FILLERS = new Set(['please', 'thanks', 'thank', 'you', 'merci', 'thing', 'plz']);

export const TRY_AGAIN = new Set([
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
