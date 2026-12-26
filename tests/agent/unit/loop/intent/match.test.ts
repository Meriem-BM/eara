import { matchDecision, matchTryAgain } from '@agent/loop/intent/match.ts';
import { describe, expect, it } from 'vitest';

describe('yes or no to a proposed change', () => {
  it.each([
    'yes',
    'Yes!',
    'ok 👍',
    'oui',
    'Go ahead.',
    "d'accord",
    'Book it',
    'yes please',
    'Yes, go ahead',
    'yes book it',
    'sure thing',
    'go for it',
    'oui merci',
  ])('%s is yes', (m) => expect(matchDecision(m)).toBe('yes'));

  it.each(['no', 'Non.', '👎', 'cancel', "don't", 'no thanks', 'non merci'])('%s is no', (m) =>
    expect(matchDecision(m)).toBe('no'),
  );

  it.each(['yes but at 3pm', 'no thanks, move it', 'make it 3 pm', '', 'please', 'yes no'])(
    '%s is neither',
    (m) => expect(matchDecision(m)).toBeNull(),
  );

  it.each(['yes?', 'ok 2', 'yes, 3', 'yes ❌', 'sure 🙅', 'نعم؟'])(
    '%s is not a plain yes: a number, a question or another sign changes it',
    (m) => expect(matchDecision(m)).toBeNull(),
  );

  it.each(['👍🏽', 'yes 🙏', '"yes"', 'yes ✅', 'yes 😊', 'ok 👌'])('%s is still yes', (m) =>
    expect(matchDecision(m)).toBe('yes'),
  );
});

describe('"try again"', () => {
  it.each(['Try again!', 'try   again please', 'retry', 'Again.', 'réessaie 🙏', 'Recommence'])(
    '%s asks to go on',
    (message) => expect(matchTryAgain(message)).toBe(true),
  );

  it.each(['try again with Lina', 'when is it again?', 'again and again', ''])(
    '%s is a message of its own',
    (message) => expect(matchTryAgain(message)).toBe(false),
  );
});
