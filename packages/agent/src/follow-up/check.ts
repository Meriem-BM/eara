import { type FinishedCall, type FollowUpDraft, foldCase } from '@eara/core';
import { redactSecrets } from '@eara/guard';
import { DATE, DAY_WORDS, dateKey, keysOfBareDays } from './dates.ts';
import { numbersIn, withDigits } from './numbers.ts';

// What code can check in a draft: that its facts were said in the call, and that it reads like a
// person wrote it. Whether it is any good is for the model that reads it as its recipient.

const MAX_WORDS = 120;

/** What people write when they have nothing to say. */
const STOCK_PHRASES =
  /hope (?:this|you)[^.]{0,30}(?:well|finds you)|just (?:checking in|following up|wanted to)|circl(?:e|ing) back|touch(?:ing)? base|reach(?:ing)? out|(?:great|lovely|good|nice|pleasure) (?:to )?(?:speak|talk|chat|meet|connect)ing|(?:was|were) (?:great|lovely|a pleasure) (?:to )?(?:speak|talk|chat|meet|connect)|as (?:discussed|per)|per our|don['’]t hesitate|feel free|look(?:ing)? forward|let me know if you have any|excited to|thrilled|moving forward|next steps|valuable|at your earliest|please find/iu;

const LINK = /https?:\/\/[^\s]*[^\s.,!?)]/giu;

/** These start with a capital anywhere. */
const ALWAYS_CAPITAL = new Set(['i', 'ok']);

/** They read as ordinary words more often than as amounts: "the one thing", "your first order". */
const SMALL_WORDS = /\b(?:one|two|first|second)\b(?![\s-]+(?:hundred|thousand|million))/giu;

interface Asking {
  sender: string;
  /** What the sender asked for may be in the draft too. */
  askerWords: readonly string[];
}

/** What is wrong with a draft, said so its writer can put it right. Empty when nothing is. */
export function problemsIn(draft: FollowUpDraft, call: FinishedCall, asking: Asking): string[] {
  return [
    ...unsaidFacts(draft.text, call, asking),
    ...unsaidPromises(draft, call, asking.askerWords),
    ...styleProblems(draft.text),
  ];
}

/** Every number, date, name and link that nobody mentioned. */
export function unsaidFacts(text: string, call: FinishedCall, asking: Asking): string[] {
  const source = sourceOf(call, asking);
  const unsaid: string[] = [];
  /** Checks each match, and leaves it out of the text so nothing is checked twice. */
  const take = (from: string, pattern: RegExp, wasSaid: (found: string) => boolean) =>
    from.replace(pattern, (found) => {
      if (!wasSaid(found)) unsaid.push(found);
      return ' ';
    });

  const withoutLinks = take(text, LINK, (link) => source.text.includes(link));
  const spelled = withDigits(withoutLinks.replace(SMALL_WORDS, ' '));
  const withoutDates = take(spelled, DATE, (date) => source.dates.has(dateKey(date)));
  const withoutDays = take(withoutDates, DAY_WORDS, (day) => source.days.has(foldCase(day)));
  unsaid.push(
    ...numbersIn(withoutDays)
      .filter((number) => !source.numbers.has(number))
      .map(String),
    ...namesIn(withoutLinks.replace(DATE, ' ').replace(DAY_WORDS, ' ')).filter(
      (name) => !source.words.has(foldCase(name)),
    ),
  );
  return unsaid.map((fact) => `"${fact}" wasn't said in the call.`);
}

/** Everything a draft may take a fact from. */
function sourceOf({ title, startedAt, guests, team, lines }: FinishedCall, asking: Asking) {
  const people = [asking.sender, ...guests, ...team];
  const text = [title, ...people, ...lines.map((line) => line.text), ...asking.askerWords].join(
    '\n',
  );
  const spelled = withDigits(text);
  return {
    text,
    numbers: new Set(numbersIn(spelled)),
    dates: new Set([
      ...[...spelled.matchAll(DATE)].map(([date]) => dateKey(date)),
      ...keysOfBareDays(spelled, startedAt),
    ]),
    days: new Set([...text.matchAll(DAY_WORDS)].map(([day]) => foldCase(day))),
    words: new Set(wordsIn(text).map(foldCase)),
  };
}

const wordsIn = (text: string): string[] =>
  [...text.matchAll(/\p{L}[\p{L}\p{N}]*/gu)].map(([word]) => word);

const sentencesIn = (text: string): string[] =>
  text
    .split(/(?<=[.!?:])\s+|\n+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '');

/**
 * Words with a capital that isn't there because a sentence starts. A name at the start is left to
 * the model that reads the draft.
 */
const namesIn = (text: string): string[] =>
  sentencesIn(text).flatMap((sentence) =>
    wordsIn(sentence)
      .slice(1)
      .filter((word) => /^\p{Lu}/u.test(word) && !ALWAYS_CAPITAL.has(foldCase(word))),
  );

/** Every sentence that promises something for us needs words of ours that promised it. */
function unsaidPromises(
  { text, promises }: FollowUpDraft,
  { team, lines }: FinishedCall,
  askerWords: readonly string[],
): string[] {
  const ours = [
    ...lines.filter(({ speaker }) => team.includes(speaker)).map(({ text: said }) => said),
    ...askerWords,
  ];
  const made = promises.filter(
    ({ quote }) => quote.trim() !== '' && ours.some((said) => said.includes(quote.trim())),
  );
  const isPromise = promiseTest(team);
  return sentencesIn(text)
    .filter(isPromise)
    .filter((sentence) => !made.some(({ words }) => overlap(sentence, words.trim())))
    .map((sentence) => `"${sentence}" promises something nobody on our side said.`);
}

const overlap = (sentence: string, words: string): boolean =>
  words !== '' && (sentence.includes(words) || words.includes(sentence));

/** Finds "I'll", "we can" or "Hana will", and their other forms. */
function promiseTest(team: readonly string[]): (sentence: string) => boolean {
  const names = team.flatMap((name) => wordsIn(name).slice(0, 1));
  // Unlike \b, this also knows that a name can start with "É".
  const who = `(?<!\\p{L})(?:${['I', 'we', ...names].join('|')})`;
  const will = new RegExp(
    `${who}(?:['’]ll| will| won['’]t|(?:['’](?:m|re|s)| am| are| is) going to)\\b`,
    'iu',
  );
  const can = new RegExp(`${who} can\\b`, 'iu');
  // "What's the last day we can order?" offers nothing.
  return (sentence) => will.test(sentence) || (can.test(sentence) && !sentence.endsWith('?'));
}

function styleProblems(text: string): string[] {
  const words = text.split(/\s+/u).length;
  const questions = text.split('?').length - 1;
  const stock = STOCK_PHRASES.exec(text)?.[0];
  const problems: [boolean, string][] = [
    [words > MAX_WORDS, `It has ${words} words. Use fewer than ${MAX_WORDS}.`],
    [questions > 1, 'It asks more than one question.'],
    [stock !== undefined, `"${stock}" is a stock phrase.`],
    [/—|\s–\s/u.test(text), 'It has a dash between two thoughts. Write two sentences.'],
    [/\[[^\]]*\]|█/u.test(text), 'It leaves something to fill in.'],
    [redactSecrets(text).kinds.length > 0, 'It has a password, a key or a card number in it.'],
  ];
  return problems.flatMap(([wrong, problem]) => (wrong ? [problem] : []));
}
