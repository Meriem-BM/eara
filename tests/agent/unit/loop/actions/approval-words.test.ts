import { decisionOf } from '@agent/loop/actions/approval-words.ts';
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
  ])('%s is yes', (m) => expect(decisionOf(m)).toBe('yes'));

  it.each(['no', 'Non.', '👎', 'cancel', "don't", 'no thanks', 'non merci'])('%s is no', (m) =>
    expect(decisionOf(m)).toBe('no'),
  );

  it.each(['yes but at 3pm', 'no thanks, move it', 'make it 3 pm', '', 'please', 'yes no'])(
    '%s is neither',
    (m) => expect(decisionOf(m)).toBeNull(),
  );
});
