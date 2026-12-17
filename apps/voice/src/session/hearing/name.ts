import {
  DISMISSAL_MAX_WORDS,
  DISMISSALS,
  GREETINGS,
  NAME,
  SOUNDS_LIKE_THE_NAME,
  STARTS_WITH_THE_NAME,
} from '../../common/constants/words.ts';
import { wordsOf } from '../../common/text.ts';

// Is a line spoken to Eara? Only its name at the start ("Eara, …", "hey Eara …") or at
// the end ("… right, Eara?") counts. "I asked Eara yesterday" is talk about it, not to it.

const name = NAME.toLowerCase();

export interface AddressOptions {
  /** People in the call: a participant called Ira is not a misheard Eara. */
  participantNames?: ReadonlySet<string>;
}

/**
 * `final` is false for a line still being transcribed: its start can already open
 * the floor, but its last word may still change.
 */
export function isAddressed(text: string, final: boolean, options: AddressOptions = {}): boolean {
  const words = wordsOf(text);
  const greeted = words[0] !== undefined && GREETINGS.has(words[0]);
  const at = greeted ? 1 : 0;
  const first = words[at];
  if (first === name) return true;
  if (first !== undefined && soundsLikeName(first, options) && (greeted || pausesAfter(text, at))) {
    return true;
  }
  return final && words.length > 1 && words.at(-1) === name;
}

/** "Thanks, Eara", "not now Eara" */
export function isDismissal(text: string): boolean {
  const words = wordsOf(text);
  if (!words.includes(name) || words.length > DISMISSAL_MAX_WORDS) return false;
  const rest = words.filter((word) => word !== name).join(' ');
  return DISMISSALS.some((pattern) => pattern.test(rest));
}

/** "Eara, who owns it?" → "who owns it?" */
export const withoutName = (text: string): string => text.replace(STARTS_WITH_THE_NAME, '').trim();

function soundsLikeName(word: string, { participantNames }: AddressOptions): boolean {
  if (!SOUNDS_LIKE_THE_NAME.test(word)) return false;
  return ![...(participantNames ?? [])].some((person) => wordsOf(person).includes(word));
}

/** "Era, when…" is someone calling it; "Era of cheap models…" is not. */
function pausesAfter(text: string, wordIndex: number): boolean {
  const token = text.trim().split(/\s+/)[wordIndex] ?? '';
  return /[,.!?:;]$/.test(token);
}
