import { firstMeetingOf } from '@evals/memory/prepare/record-checks.ts';
import { expect, it } from 'vitest';

it('checks a memory against the meeting it came from, not a later one that mentions it', () => {
  const promise = {
    id: 'promise',
    kind: 'commitment',
    person: 'Lina',
    content: 'Send the designs.',
  };
  const news = { id: 'news', kind: 'status', person: null, content: 'The designs are in.' };

  const checked = firstMeetingOf(
    ['m1', 'm2'],
    new Map([
      ['m1', [promise]],
      ['m2', [promise, news]],
    ]),
  );

  expect([...checked]).toEqual([
    ['m1', [promise]],
    ['m2', [news]],
  ]);
});
