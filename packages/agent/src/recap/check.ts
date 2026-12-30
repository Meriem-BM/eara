import type { RecapInput, WrittenRecap } from '@eara/core';
import { unsaidFacts, writingProblems } from '../follow-up/check.ts';
import { wordsIn } from '../follow-up/words.ts';
import { checkWeekdays, dateKeysIn, keyOfDay } from './days.ts';
import type { NotedPromise } from './types/recap.ts';

// What code can check in a recap: that its facts were said, that no dated promise is left out, and
// that it talks to its reader.

/** What to put right, said so its writer can. Empty when nothing is wrong. */
export function problemsInRecap(
  { subject, opening, yours, others, open }: WrittenRecap,
  { call, noted, reader }: Omit<RecapInput, 'problems'>,
  promised: readonly NotedPromise[],
): string[] {
  const parts = [subject, opening, ...yours, others ?? '', open ?? ''];
  const written = parts.join('\n');
  const { title, startedAt, people, lines } = call;
  const finished = { title, startedAt, guests: people, team: [], lines };
  const remembered = [...noted.decided, ...noted.promised];
  return [
    // Each on its own, or "January" at the end of one and "10" at the start of the next is a date.
    ...parts.flatMap((part) => {
      const days = checkWeekdays(part, startedAt);
      const asking = { sender: reader, askerWords: remembered };
      return [...days.wrong, ...unsaidFacts(days.text, finished, asking)];
    }),
    ...leftOut(written, promised),
    ...namesReader(written, reader, people),
    ...writingProblems(written),
  ];
}

function leftOut(written: string, promised: readonly NotedPromise[]): string[] {
  const dates = dateKeysIn(written);
  return promised
    .filter(({ due }) => due !== null && !dates.has(keyOfDay(due)))
    .map(({ text }) => `This promise or its date is missing: "${text}".`);
}

/** Not when someone else there has the same first name. */
function namesReader(written: string, reader: string, people: readonly string[]): string[] {
  const name = firstName(reader);
  const sameName = people.filter((person) => firstName(person) === name);
  if (sameName.length > 1 || !wordsIn(written).includes(name)) return [];
  return [`${name} is the reader. Write "you".`];
}

const firstName = (name: string): string => wordsIn(name)[0] ?? name;
