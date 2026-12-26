import { FILLERS, NO, PHRASES, TRY_AGAIN, YES } from './phrases.ts';

// Compares a reply with the known phrases. The whole message has to match, so "yes but at
// 3pm" is not a yes.

/** A yes, a no, a thank you or a smile. Any other sign may change the answer: "yes ❌". */
const HARMLESS_SIGNS = '👍👎🙏✅✔☑👌🙂😊😀😃😄😁🤝🙌👏🎉';

/** A number, a question mark or a sign we don't know: "ok 2", "yes?". */
const CHANGES_THE_ANSWER = new RegExp(
  `[\\p{N}?？؟]|(?![${HARMLESS_SIGNS}])\\p{Extended_Pictographic}`,
  'u',
);

/** Returns null when the reply is not a plain yes or no. */
export function matchDecision(message: string): 'yes' | 'no' | null {
  if (CHANGES_THE_ANSWER.test(message)) return null;
  let said = ` ${plainWords(message)} `;
  for (const [phrase, answer] of Object.entries(PHRASES))
    said = said.replaceAll(` ${phrase} `, ` ${answer} `);
  const answers = said
    .trim()
    .split(' ')
    .filter((word) => word !== '' && !FILLERS.has(word));
  if (answers.length === 0) return null;
  if (answers.every((word) => YES.has(word))) return 'yes';
  if (answers.every((word) => NO.has(word))) return 'no';
  return null;
}

export const matchTryAgain = (message: string): boolean => TRY_AGAIN.has(plainWords(message));

/** Removes capitals, punctuation and extra spaces, so "Yes!" and "yes" are the same. */
const plainWords = (message: string): string =>
  message
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^\p{L}\s'👍👎-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
