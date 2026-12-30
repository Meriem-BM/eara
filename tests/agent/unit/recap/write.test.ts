import { writeRecap } from '@agent/recap/write.ts';
import type { RecapInput, WrittenRecap } from '@eara/core';
import { expect, it } from 'vitest';

const CALL = {
  title: 'Weekly studio sync',
  startedAt: new Date('2026-12-30T23:01:00Z'),
  people: ['Lina Haddad', 'Omar Said', 'Sara'],
  lines: [
    { speaker: 'Lina Haddad', text: 'The booking screen goes live on January 27.' },
    { speaker: 'Omar Said', text: "The calendar sync drops events. I'll fix it by January 22." },
    { speaker: 'Lina Haddad', text: 'The ten euro plan feels low. We talk again next week.' },
  ],
};
const NOTED = {
  decided: ['The booking screen goes live on January 27'],
  promised: [{ text: 'Omar will fix the calendar sync', due: '2027-01-22' }],
};
const GOOD: WrittenRecap = {
  subject: 'Booking screen moves to January 27',
  opening: 'The booking screen goes live on Wednesday, January 27, because the sync drops events.',
  yours: ['Fix the calendar sync by Friday, January 22.'],
  others: null,
  open: 'Lina finds the €10 plan low. You talk again next week.',
};

/** Writes these in turn, and keeps what it was asked. */
async function recap(...given: Partial<WrittenRecap>[]) {
  const asked: RecapInput[] = [];
  const writer = {
    version: 'recap@fake',
    write: async (input: RecapInput) => {
      asked.push(input);
      return { ...GOOD, ...given[Math.min(asked.length, given.length) - 1] };
    },
  };
  const written = await writeRecap(writer, { call: CALL, noted: NOTED, reader: 'Omar Said' });
  return { written, problems: asked.at(-1)?.problems };
}

it('gives a recap whose facts were all said, with the weekday of each date', async () => {
  expect(await recap({})).toEqual({ written: GOOD, problems: [] });
});

it('does not read a date across two parts of it', async () => {
  const parts = { subject: 'Studios open in January', opening: '10 euro feels low to Lina.' };
  expect((await recap(parts)).problems).toEqual([]);
});

it.each([
  ['a name nobody said', { others: 'Then Northbay takes over.' }, 'Northbay'],
  ['a date nobody said', { opening: 'It goes live on January 29.' }, 'January 29'],
  ['the wrong weekday', { opening: 'It goes live on Monday, January 27.' }, 'Monday'],
  ['a promise left out', { yours: [] }, 'Omar will fix the calendar sync'],
  ['the reader as someone else', { open: 'Lina and Omar talk again next week.' }, 'Omar'],
])('has %s written again, and gives none when it stays', async (_what, wrong, problem) => {
  expect((await recap(wrong, {})).written).toEqual(GOOD);
  const { written, problems } = await recap(wrong);
  expect(written).toBeNull();
  expect(problems).toEqual([expect.stringContaining(problem)]);
});
