import { type CallLine, type FinishedCall, type FollowUpDraft, foldCase } from '@eara/core';
import { withDigits } from './numbers.ts';
import { sentencesIn, wordsIn } from './words.ts';

// Finds what a draft promises for our side, and whether one of us really said it.

/** Words that don't change what is promised. */
const SMALL_WORDS = new Set(
  'a an the i we you he she they it me us him her them my our your his their will ll can m re s am are is be going to on by in at of for with that this and so then'.split(
    ' ',
  ),
);

const REFUSAL = /n['’]t\b|\b(?:not|never|cannot)\b/iu;

type IsPromise = (sentence: string) => boolean;

/** Every sentence that promises something for us needs words of ours that promised it. */
export function unsaidPromises(
  { text, promises }: FollowUpDraft,
  { team, lines }: FinishedCall,
  askerWords: readonly string[],
): string[] {
  const isPromise = promiseTest(team);
  const ours = lines.filter(({ speaker }) => team.includes(speaker));
  const said = [...ours.map((line) => line.text), ...askerWords];
  const quoted = promises.filter(
    ({ quote }) => quote.trim() !== '' && said.some((words) => words.includes(quote.trim())),
  );
  const made = promisesMadeIn(ours, isPromise);
  return sentencesIn(text)
    .filter(isPromise)
    .filter((sentence) => !quoted.some(({ words }) => overlap(sentence, words.trim())))
    .filter((sentence) => !partsOf(sentence).filter(isPromise).every(isAmong(made)))
    .map((sentence) => `"${sentence}" promises something nobody on our side said.`);
}

const overlap = (sentence: string, words: string): boolean =>
  words !== '' && (sentence.includes(words) || words.includes(sentence));

const partsOf = (sentence: string): string[] => sentence.split(/[,;:]\s/u);

interface Promised {
  words: ReadonlySet<string>;
  refused: boolean;
}

/** What each of us promised out loud. Whoever said "I'll" is part of it. */
const promisesMadeIn = (lines: readonly CallLine[], isPromise: IsPromise): Promised[] =>
  lines.flatMap(({ speaker, text }) =>
    sentencesIn(text)
      .filter((sentence) => isPromise(sentence) && !sentence.endsWith('?'))
      .map((sentence) => ({
        words: new Set(meaningOf(`${speaker} ${sentence}`)),
        refused: REFUSAL.test(sentence),
      })),
  );

/** Models often repeat a promise in the same words and forget to quote it. */
const isAmong =
  (made: readonly Promised[]) =>
  (part: string): boolean => {
    const meaning = meaningOf(part);
    const refused = REFUSAL.test(part);
    return (
      meaning.length > 0 &&
      made.some((one) => one.refused === refused && meaning.every((word) => one.words.has(word)))
    );
  };

/** The words and numbers that say what is promised. "The 20th" is the same as "20". */
const meaningOf = (text: string): string[] => {
  const spelled = withDigits(text).replaceAll(/(\d)(?:st|nd|rd|th)\b/giu, '$1');
  return [...spelled.matchAll(/[\p{L}\p{N}]+/gu)]
    .map(([word]) => foldCase(word))
    .filter((word) => !SMALL_WORDS.has(word));
};

/** Finds "I'll", "we can" or "Hana will", and their other forms. "I'll need" asks for something. */
function promiseTest(team: readonly string[]): IsPromise {
  const names = team.flatMap((name) => wordsIn(name).slice(0, 1));
  // Unlike \b, this also knows that a name can start with "É".
  const who = `(?<!\\p{L})(?:${['I', 'we', ...names].join('|')})`;
  const will = new RegExp(
    `${who}(?:['’]ll| will| won['’]t|(?:['’](?:m|re|s)| am| are| is) going to)\\b(?! need\\b)`,
    'iu',
  );
  const can = new RegExp(`${who} can\\b`, 'iu');
  // "What's the last day we can order?" offers nothing.
  return (sentence) => will.test(sentence) || (can.test(sentence) && !sentence.endsWith('?'));
}
