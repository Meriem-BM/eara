import { foldCase, wordsOf } from '../common/text.ts';
import type { Listeners } from '../types/hearing.ts';
import {
  AROUND_NO,
  AROUND_STOP,
  AROUND_YES,
  ASKS,
  ASKS_THEM,
  BEFORE_A_NOUN,
  CLEAR_YES,
  DISMISSAL_MAX_WORDS,
  DISMISSALS,
  GREETINGS,
  NEVER_MIND,
  NEW_QUESTION,
  SAYS_NO,
  SAYS_STOP,
  SAYS_YES,
  TAKES_IT_BACK,
} from './words.ts';

// Is a line spoken to the assistant? Only its name at the start ("Nova, …", "hey Nova …") or at the
// end ("… right, Nova?") counts. "I asked Nova yesterday" is talk about it, not to it. With one
// person on the line there is no name to say, and nothing here finds one.

export type NameMatcher = ReturnType<typeof createNameMatcher>;

export function createNameMatcher(listeners: Listeners) {
  const group = listeners.kind === 'group' ? listeners : null;
  const name = group === null ? null : foldCase(group.assistant.name);
  const others = group?.names ?? new Set<string>();
  const atTheStart = name === null ? null : startsWith(name);

  const isName = (word: string | undefined) => name !== null && word === name;

  function soundsLikeName(word: string): boolean {
    if (group?.assistant.soundsLike?.test(word) !== true) return false;
    return ![...others].some((person) => wordsOf(person).includes(word));
  }

  /** "Nova?", and nothing else */
  function isOnlyTheName(text: string): boolean {
    const words = wordsOf(text);
    return words.length === 1 && (isName(words[0]) || soundsLikeName(words[0] ?? ''));
  }

  /** "What did we agree, Nova?", or "… nover?" */
  function endsWithName(text: string, words: readonly string[]): boolean {
    const last = words.at(-1) ?? '';
    if (isName(last)) return true;
    const isNoun = BEFORE_A_NOUN.has(words.at(-2) ?? '');
    return text.trim().endsWith('?') && !isNoun && soundsLikeName(last);
  }

  /** The name at the start of a sentence: "Nova, …", "hey Nova …". */
  function startsWithCall(sentence: string): boolean {
    const words = wordsOf(sentence);
    const greeted = words[0] !== undefined && GREETINGS.has(words[0]);
    const at = greeted ? 1 : 0;
    const first = words[at];
    if (isName(first)) return true;
    if (first === undefined || !soundsLikeName(first)) return false;
    return greeted || pausesAfter(sentence, at) || ASKS.has(words[at + 1] ?? '');
  }

  /** "Okay, thanks. And Nova, who owns it?": only with a pause, or it is talk about it. */
  function callsLater(text: string): boolean {
    return sentencesOf(text)
      .slice(1)
      .some((sentence) => {
        const call = sentence.replace(/^(and|but|so)[,\s]+/i, '');
        const [first] = wordsOf(call);
        return first !== undefined && mayBeName(first) && pausesAfter(call, 0);
      });
  }

  const isColleague = (word: string | undefined) =>
    word !== undefined &&
    !isName(word) &&
    [...others].some((person) => wordsOf(person)[0] === word);

  /** "Malik, …" at the start of a sentence, or between commas with a question after it. */
  const callsColleague = (sentence: string): boolean =>
    (isColleague(wordsOf(sentence)[0]) && pausesAfter(sentence, 0)) ||
    [...sentence.matchAll(BETWEEN_COMMAS)].some(
      ([, word = '', next = '']) => isColleague(foldCase(word)) && ASKS_THEM.has(foldCase(next)),
    );

  const mayBeName = (word: string) => isName(word) || soundsLikeName(word);

  /** Every word is one of these or the name, and at least one of them says it. */
  function saysOnly(text: string, says: ReadonlySet<string>, around: ReadonlySet<string>) {
    const words = wordsOf(text);
    return (
      words.some((word) => says.has(word)) &&
      words.every((word) => says.has(word) || around.has(word) || mayBeName(word))
    );
  }

  function withoutName(text: string): string {
    if (atTheStart === null) return text.trim();
    const [call = '', greeting = '', word = '', pause] = CALL.exec(text) ?? [];
    const isMisheard = soundsLikeName(foldCase(word)) && (greeting !== '' || pause !== '');
    const rest = (isMisheard ? text.slice(call.length) : text.replace(atTheStart, '')).trim();
    // "Okay, Nova." says okay, and "Hey, Nova." says nothing.
    return rest === '' && foldCase(greeting).startsWith('ok') ? greeting : rest;
  }

  return {
    isOnlyTheName,

    /**
     * `final` is false for a line still being transcribed: its start can already open
     * the floor, but its last word may still change.
     */
    isAddressed: (text: string, final: boolean): boolean => {
      if (startsWithCall(text) || callsLater(text)) return true;
      return final && (isOnlyTheName(text) || endsWithName(text, wordsOf(text)));
    },

    /** "Thanks, Nova", "not now Nova" */
    isDismissal: (text: string): boolean => {
      const words = wordsOf(text);
      if (text.trim().endsWith('?')) return false;
      if (!words.some(isName) || words.length > DISMISSAL_MAX_WORDS) return false;
      const rest = words.filter((word) => !isName(word)).join(' ');
      return DISMISSALS.some((pattern) => pattern.test(rest));
    },

    /** "Stop.", "Wait, wait", "Okay, hold on a second" */
    saysStop: (text: string): boolean => saysOnly(text, SAYS_STOP, AROUND_STOP),

    /** "Yes, please, Nova", "Sure, go ahead" */
    saysYes: (text: string): boolean => saysOnly(text, SAYS_YES, AROUND_YES),

    /** "Yes, note that one", but not "Yes, who owns it?" */
    startsWithYes: (text: string): boolean => {
      const [first = '', ...rest] = wordsOf(text);
      return (
        CLEAR_YES.has(first) &&
        pausesAfter(text, 0) &&
        !rest.some((word) => TAKES_IT_BACK.has(word)) &&
        !NEW_QUESTION.test(rest.join(' '))
      );
    },

    /** "Please don't", "No, thanks" */
    saysNo: (text: string): boolean => saysOnly(text, SAYS_NO, AROUND_NO),

    /** "Make it Friday instead", "No, I'll tell her myself" */
    takesItBack: (text: string): boolean =>
      wordsOf(text).some((word) => TAKES_IT_BACK.has(word) || SAYS_NO.has(word)),

    /** "Malik, does that work for you?": said to someone else there, and not to the assistant too. */
    isForSomeoneElse: (text: string): boolean =>
      sentencesOf(text).some(callsColleague) && !startsWithCall(text) && !callsLater(text),

    /** "Actually, never mind" */
    isNeverMind: (text: string): boolean =>
      NEVER_MIND.test(
        wordsOf(text)
          .filter((word) => !mayBeName(word))
          .join(' '),
      ),

    /** "Nova, who owns it?" → "who owns it?" */
    withoutName,

    /**
     * "Dira, yes, go ahead" → "yes, go ahead", for a line that was meant for the assistant. "Friday,
     * please" stays whole: only before a yes or a no is the first word surely a name.
     */
    withoutMisheardName: (text: string): string => {
      const [first = '', next = ''] = wordsOf(text);
      const isAnswer = SAYS_YES.has(first) || SAYS_NO.has(first);
      const answersNext = SAYS_NO.has(next) || CLEAR_YES.has(next) || GREETINGS.has(next);
      if (isAnswer || !answersNext || !pausesAfter(text, 0)) return text;
      return text.trim().replace(/^\S+\s+/, '');
    },
  };
}

const sentencesOf = (text: string): string[] => text.trim().split(/(?<=[.!?])\s+/);

/** "…, Malik, are …" */
const BETWEEN_COMMAS = /,\s*([\p{L}\p{N}]+),\s+([\p{L}\p{N}]+)/gu;

/** A first word that may be the name, after a greeting or not, with the pause that follows it. */
const CALL = /^\s*(?:(hey|hi|ok|okay)[,\s]+)?([\p{L}\p{N}]+)(?![\p{L}\p{N}'])([,.!?:;]?)\s*/iu;

/** The name, after a greeting or not, with the pause that follows it. */
const startsWith = (name: string) =>
  new RegExp(
    `^((?:hey|hi|ok|okay)[,\\s]+)?${name.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')}(?![\\p{L}\\p{N}'])[,.!?]?\\s*`,
    'iu',
  );

/** "Nover, when…" is someone calling it. "Nover of cheap models…" is not. */
function pausesAfter(text: string, wordIndex: number): boolean {
  const token = text.trim().split(/\s+/)[wordIndex] ?? '';
  return /[,.!?:;]$/.test(token);
}
