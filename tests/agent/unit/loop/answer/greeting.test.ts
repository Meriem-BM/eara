import { greeted } from '@agent/loop/answer/greeting.ts';
import { en } from '@agent/wording/en.ts';
import { expect, it } from 'vitest';

const toSara = (answer: string) => greeted(answer, 'Sara Lindqvist', en.reply);

it('an email opens with a greeting when the model left it out', () => {
  expect(toSara('The launch is January 20.')).toBe('Hi Sara,\n\nThe launch is January 20.');
  // Naming them is not greeting them.
  expect(toSara('Sara Lindqvist leads it, with Omar.')).toBe(
    'Hi Sara,\n\nSara Lindqvist leads it, with Omar.',
  );
});

it('an email that already greets them is left alone', () => {
  for (const answer of [
    'Hi Sara,\n\nThe launch is January 20.',
    'Bonjour Sara, le lancement est le 20 janvier.',
    'Good morning Sara Lindqvist!\nThe launch is January 20.',
    'SARA,\nThe launch is January 20.',
  ]) {
    expect(toSara(answer)).toBe(answer);
  }
});
