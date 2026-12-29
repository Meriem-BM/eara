import {
  AROUND_STOP,
  ASKS,
  BEFORE_A_NOUN,
  DISMISSAL_MAX_WORDS,
  DISMISSALS,
  GREETINGS,
  NAME,
  NEVER_MIND,
  SAYS_STOP,
  SOUNDS_LIKE_THE_NAME,
  STARTS_WITH_THE_NAME,
  YES,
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
  if (first !== undefined && soundsLikeName(first, options)) {
    if (greeted || pausesAfter(text, at) || ASKS.has(words[at + 1] ?? '')) return true;
  }
  return final && (isOnlyTheName(text, options) || endsWithName(text, words, options));
}

/** "Eara?", and nothing else */
export function isOnlyTheName(text: string, options: AddressOptions): boolean {
  const words = wordsOf(text);
  return words.length === 1 && (words[0] === name || soundsLikeName(words[0] ?? '', options));
}

/** "What did we agree with them": asked, though not yet to anyone. */
export const isAsking = (text: string): boolean =>
  text.trim().endsWith('?') || ASKS.has(wordsOf(text)[0] ?? '');

/** "Thanks, Eara", "not now Eara" */
export function isDismissal(text: string): boolean {
  const words = wordsOf(text);
  if (text.trim().endsWith('?')) return false;
  if (!words.includes(name) || words.length > DISMISSAL_MAX_WORDS) return false;
  const rest = words.filter((word) => word !== name).join(' ');
  return DISMISSALS.some((pattern) => pattern.test(rest));
}

/** "Stop.", "Wait, wait", "Okay, hold on a second" */
export function saysStop(text: string): boolean {
  const words = wordsOf(text);
  return (
    words.some((word) => SAYS_STOP.has(word)) &&
    words.every((word) => SAYS_STOP.has(word) || AROUND_STOP.has(word))
  );
}

/** "Actually, never mind" */
export const isNeverMind = (text: string): boolean => NEVER_MIND.test(withoutName(text));

export const isYes = (text: string): boolean => YES.test(text);

/** "Malik, does that work for you?": said to someone else in the call. */
export function isForAColleague(text: string, participantNames: ReadonlySet<string>): boolean {
  const [first] = wordsOf(text);
  if (first === undefined || first === name || !pausesAfter(text, 0)) return false;
  return [...participantNames].some((person) => wordsOf(person)[0] === first);
}

/** "Eara, who owns it?" → "who owns it?" */
export const withoutName = (text: string): string => text.replace(STARTS_WITH_THE_NAME, '').trim();

function soundsLikeName(word: string, { participantNames }: AddressOptions): boolean {
  if (!SOUNDS_LIKE_THE_NAME.test(word)) return false;
  return ![...(participantNames ?? [])].some((person) => wordsOf(person).includes(word));
}

/** "What did we agree, Eara?", or "… era?" */
function endsWithName(text: string, words: readonly string[], options: AddressOptions): boolean {
  const last = words.at(-1) ?? '';
  if (last === name) return true;
  const isNoun = BEFORE_A_NOUN.has(words.at(-2) ?? '');
  return text.trim().endsWith('?') && !isNoun && soundsLikeName(last, options);
}

/** "Era, when…" is someone calling it. "Era of cheap models…" is not. */
function pausesAfter(text: string, wordIndex: number): boolean {
  const token = text.trim().split(/\s+/)[wordIndex] ?? '';
  return /[,.!?:;]$/.test(token);
}
