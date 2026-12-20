// The asker's answer to a proposed change, decided by code: a plain yes or no, as a whole
// message. Anything more ("yes but at 3pm") is a reply for the model, not a yes.

/** Answers of more than one word, each read as a single yes or no. */
const PHRASES: Readonly<Record<string, 'yes' | 'no'>> = {
  'go ahead': 'yes',
  'go for it': 'yes',
  'do it': 'yes',
  'book it': 'yes',
  'sounds good': 'yes',
  'vas-y': 'yes',
  "d'accord": 'yes',
  'not now': 'no',
};
const YES = new Set(['yes', 'y', 'yep', 'yeah', 'ok', 'okay', 'sure', 'confirm', '👍', 'oui']);
const NO = new Set(['no', 'n', 'nope', 'cancel', "don't", 'stop', '👎', 'non', 'annule']);
/** Politeness that changes nothing: "yes please", "no thanks", "oui merci". */
const FILLERS = new Set(['please', 'thanks', 'thank', 'you', 'merci', 'thing', 'plz']);

const words = (message: string) =>
  message
    .toLowerCase()
    .replace(/[’]/g, "'")
    .replace(/[^\p{L}\s'👍👎-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function decisionOf(message: string): 'yes' | 'no' | null {
  let said = ` ${words(message)} `;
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
