import { restsOnMemory } from '@voice-app/session/source.ts';
import { expect, it } from 'vitest';

const FOUND = 'Eara Test decided the launch is on January 20, once the Paylane review is done.';
const HEARD = ['The booking screen goes live on January 27.', "I'll finish the calendar sync."];

it.each([
  ['what memory knew', 'when do we launch?', 'January 20, after the Paylane review.', true],
  ['what was just said', 'what goes live?', 'The booking screen, on January 27.', false],
  ['that it knows nothing', 'when is the Harbor audit?', "I don't have the Harbor audit.", false],
])('an answer with %s', (_what, question, text, expected) => {
  expect(restsOnMemory({ question, text }, FOUND, HEARD)).toBe(expected);
});
