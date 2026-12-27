import { isAddressed } from '@voice/session/hearing/wake-word.ts';
import { describe, expect, it } from 'vitest';

describe('addressing', () => {
  it('hears the name the way speech to text misspells it', () => {
    for (const line of [
      'Eira, when is the beta?',
      'Era. When is the beta?',
      'Hey Ira, who owns it?',
    ]) {
      expect(isAddressed(line, true)).toBe(true);
    }
  });

  it('hears it alone, before the question', () => {
    expect(isAddressed('Era', true)).toBe(true);
  });

  it('does not take a common word or a participant for the name', () => {
    expect(isAddressed('Era of cheap models is over.', true)).toBe(false);
    expect(isAddressed('Area code first.', true)).toBe(false);
    expect(
      isAddressed('Ira, can you share the deck?', true, {
        participantNames: new Set(['Ira Cohen']),
      }),
    ).toBe(false);
  });

  it('hears it at the end of a question, and before one with no pause', () => {
    expect(isAddressed('What terms did we agree with Fernway era?', true)).toBe(true);
    expect(isAddressed('Era when do we launch Fernway?', true)).toBe(true);
    expect(isAddressed('Is this the start of a new era?', true)).toBe(false);
    expect(isAddressed('Era of cheap models, they said.', true)).toBe(false);
  });
});
