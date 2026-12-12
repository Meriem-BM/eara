// Is an utterance spoken to Eara? Only its name at the start ("Eara, …", "hey
// Eara …") or at the end ("… right, Eara?") counts. A mention in the middle ("I
// asked Eara yesterday") is talk about it, not to it.

const GREETINGS = new Set(['hey', 'hi', 'ok', 'okay', 'so']);
const DISMISSALS = [
  /^(thanks|thank you|cheers|ok|okay|got it|great)\b/,
  /^(not now|stop|that's all|never mind)\b/,
];

const wordsOf = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, ''))
    .filter((word) => word !== '');

// Speech to text writes the name the way it sounds: Era, Eira, Ira, Erra, Ara.
const SOUNDS_LIKE_THE_NAME = /^(e|a|i|ei|ai|ay|ea|ee|ey)r{1,2}(a|ah)$/;

export interface AddressOptions {
  botName?: string;
  /** People in the call: a participant called Ira is not a misheard Eara. */
  participantNames?: ReadonlySet<string>;
}

/**
 * `final` is false for a line still being transcribed: its start can already open
 * the floor (that is the fast path), but its last word may still change.
 */
export function isAddressed(text: string, final: boolean, options: AddressOptions = {}): boolean {
  const words = wordsOf(text);
  const name = (options.botName ?? 'Eara').toLowerCase();
  const greeted = words[0] !== undefined && GREETINGS.has(words[0]);
  const at = greeted ? 1 : 0;
  const first = words[at];
  if (first === name) return true;
  if (first !== undefined && soundsLikeName(first, options) && (greeted || pausesAfter(text, at))) {
    return true;
  }
  return final && words.length > 1 && words[words.length - 1] === name;
}

function soundsLikeName(word: string, options: AddressOptions): boolean {
  if (!SOUNDS_LIKE_THE_NAME.test(word)) return false;
  for (const participant of options.participantNames ?? []) {
    if (wordsOf(participant).includes(word)) return false;
  }
  return true;
}

/** "Era, when…" or "Era. When…" is someone calling it; "Era of cheap models…" is not. */
function pausesAfter(text: string, wordIndex: number): boolean {
  const token = text.trim().split(/\s+/)[wordIndex] ?? '';
  return /[,.!?:;]$/.test(token);
}

/** "Thanks, Eara", "not now Eara": the person is done with it. */
export function isDismissal(text: string, botName = 'Eara'): boolean {
  const words = wordsOf(text);
  const name = botName.toLowerCase();
  if (!words.includes(name) || words.length > 5) return false;
  const rest = words.filter((word) => word !== name).join(' ');
  return DISMISSALS.some((pattern) => pattern.test(rest));
}
