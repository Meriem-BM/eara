import { isTryAgain } from '@agent/loop/recover/try-again.ts';
import { describe, expect, it } from 'vitest';

describe('"try again"', () => {
  it.each(['Try again!', 'try   again please', 'retry', 'Again.', 'réessaie 🙏', 'Recommence'])(
    '%s asks to go on',
    (message) => expect(isTryAgain(message)).toBe(true),
  );

  it.each(['try again with Lina', 'when is it again?', 'again and again', ''])(
    '%s is a message of its own',
    (message) => expect(isTryAgain(message)).toBe(false),
  );
});
