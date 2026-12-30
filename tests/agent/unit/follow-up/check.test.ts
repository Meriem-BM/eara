import { problemsIn } from '@agent/follow-up/check.ts';
import type { FollowUpDraft } from '@eara/core';
import { describe, expect, it } from 'vitest';

// What a draft may say: only what was said in that call, or what the sender asked for.

const PIETER = 'Pieter de Vries';
const CALL = {
  title: 'Hollum Mill call',
  startedAt: new Date('2026-11-16T13:00:00Z'),
  guests: [PIETER],
  team: ['Nora Quist', 'Hana Sato'],
  lines: [
    { speaker: PIETER, text: 'The Saltmarsh linen arrives with you on January 26.' },
    { speaker: PIETER, text: 'Prices go up six percent, but only after Christmas.' },
    { speaker: 'Nora Quist', text: "Let's cut the Dune reorder to three hundred, then." },
    { speaker: 'Hana Sato', text: "I'll send you the final quantities by the twentieth." },
    { speaker: PIETER, text: 'I can give you forty-five days to pay four thousand.' },
  ],
};

const GOOD = [
  'Hi Pieter,',
  "So the linen reaches us on January 26, and we're at 300 Dune at the old price.",
  "We'll send the final quantities by November 20.",
  "What's the last day we can order and still get that price?",
  'Nora',
].join('\n\n');
const PROMISE = {
  words: "We'll send the final quantities by November 20.",
  quote: "I'll send you the final quantities by the twentieth.",
};

const check = (
  text: string,
  {
    promises = [],
    askerWords = [],
  }: { promises?: FollowUpDraft['promises']; askerWords?: string[] } = {},
) => problemsIn({ text, promises }, CALL, { sender: 'Nora Quist', askerWords });

it('lets through a draft that says only what was said', () => {
  expect(check(GOOD, { promises: [PROMISE] })).toEqual([]);
});

describe('a fact nobody said', () => {
  it.each([
    ['a number', 'We agreed on 350 Dune.', '350'],
    ['a number in words', 'We agreed on four hundred Dune.', '400'],
    ['a percentage', 'The 8% rise is fine.', '8'],
    ['a date', 'The linen comes on January 20.', 'January 20'],
    ['a date written the other way', 'The linen comes on 27 Jan.', '27 Jan'],
    ['a weekday', 'Can you confirm by Friday?', 'Friday'],
    ['a day counted from now', 'Can you confirm by next week?', 'next week'],
    ['a name', 'The linen goes to Northbay first.', 'Northbay'],
    ['a currency', 'That is $4,000 in all.', '$'],
    ['a link', 'It is all on https://tidewell.test/order now.', 'https://tidewell.test/order'],
  ])('%s is caught', (_what, text, found) => {
    expect(check(text)).toEqual([expect.stringContaining(`"${found}"`)]);
  });

  it('is fine when the sender asked for it', () => {
    const askerWords = ['say we need it by Friday, and copy Northbay'];
    expect(check('Can you confirm by Friday, with Northbay in copy?', { askerWords })).toEqual([]);
  });
});

it.each([
  '45 days',
  'forty-five days',
  '4,000',
  '6%',
  'January 26',
  '26 January',
  '26th of January',
])('knows "%s" was said, however it is written', (fact) => {
  expect(check(`That means ${fact} for us.`)).toEqual([]);
});

it('knows a currency that was said in words', () => {
  const askerWords = ['the 4,000 is in dollars'];
  expect(check('That is $4,000 in all.', { askerWords })).toEqual([]);
});

it('reads no date across two sentences', () => {
  expect(check('It arrives in January. 45 days to pay, and 4,000 in January.')).toEqual([]);
  expect(check('It arrives in January. The 6% comes later.')).toEqual([]);
});

describe('a promise', () => {
  it('needs the words of ours that made it', () => {
    expect(check(PROMISE.words)).toEqual([expect.stringContaining(PROMISE.words)]);
    expect(check('Hana will send the price list.')).toHaveLength(1);
    expect(check('We can give you the price list.')).toHaveLength(1);
  });

  it.each([
    'Hana will send the final quantities.',
    "You'll have them soon, and we'll send you the final quantities.",
    "We'll need the final quantities.",
  ])('is fine when one of us said it, though it was not quoted: %s', (text) => {
    expect(check(text)).toEqual([]);
  });

  it.each([
    ['it was refused', "We won't send the final quantities."],
    ['it was only half of it', "We'll send the final quantities and the price list."],
    ['the guest said it', 'We can give forty-five days to pay.'],
  ])("isn't fine when %s", (_why, text) => {
    expect(check(text)).toHaveLength(1);
  });

  it('is noticed whatever letter the name starts with', () => {
    const call = { ...CALL, team: ['Élodie Martin'] };
    const draft = { text: 'Élodie will send the quantities.', promises: [] };
    expect(problemsIn(draft, call, { sender: 'Nora Quist', askerWords: [] })).toHaveLength(1);
  });

  it.each([
    ['nobody said them', "I'll send you everything tomorrow."],
    ['the guest said them', 'I can give you forty-five days to pay four thousand.'],
    ['they are empty', ' '],
  ])("doesn't count when %s", (_why, quote) => {
    expect(check(PROMISE.words, { promises: [{ ...PROMISE, quote }] })).toHaveLength(1);
  });
});

describe('how it reads', () => {
  it.each([
    ['two questions', 'When does it ship? And from where?'],
    ['a stock phrase', 'I hope this email finds you well.'],
    ['a stock phrase in the middle', "The linen is late, so please don't hesitate to call."],
    ['a dash between two thoughts', 'The linen is late — so we wait.'],
    ['something left to fill in', 'The linen comes on [date].'],
    ['a word that was forgotten', 'The linen goes to ███ first.'],
  ])('%s is caught', (_what, text) => {
    expect(check(text)).not.toEqual([]);
  });

  it('has no secret in it', () => {
    const text = 'The password is correct-horse-battery.';
    expect(check(text)).toEqual([expect.stringContaining('a password')]);
  });

  it('is short', () => {
    expect(check('the linen is late and '.repeat(40))).toEqual([expect.stringContaining('words')]);
  });
});
