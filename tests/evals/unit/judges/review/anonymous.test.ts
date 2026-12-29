import { anonymous } from '@evals/judges/review/anonymous.ts';
import { expect, it } from 'vitest';

it('takes out names, addresses, links and long numbers, and leaves other words alone', () => {
  const text =
    "Did omar said's team mail ana@client.test or call +33 6 12 34 56 78 about Fernway? See https://x.test/a. Analysis by 5 pm.";

  expect(anonymous(text, ['Omar Said', 'Ana Lima', 'Fernway'])).toBe(
    "Did [name]'s team mail [email] or call [number] about [name]? See [link] Analysis by 5 pm.",
  );
});
