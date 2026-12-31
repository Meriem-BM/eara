import { createNameMatcher } from '@voice/hearing/name.ts';
import { describe, expect, it } from 'vitest';

const matcher = (...names: string[]) =>
  createNameMatcher({
    kind: 'group',
    assistant: { name: 'Eara', soundsLike: /^(e|a|i|ei|ai|ay|ea|ee|ey)r{1,2}(a|ah)$/ },
    names: new Set(names),
  });
const { isAddressed, isDismissal, withoutName } = matcher();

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
    expect(matcher('Ira Cohen').isAddressed('Ira, can you share the deck?', true)).toBe(false);
  });

  it('hears it at the end of a question, and before one with no pause', () => {
    expect(isAddressed('What terms did we agree with Fernway era?', true)).toBe(true);
    expect(isAddressed('Era when do we launch Fernway?', true)).toBe(true);
    expect(isAddressed('Is this the start of a new era?', true)).toBe(false);
    expect(isAddressed('Era of cheap models, they said.', true)).toBe(false);
  });
});

describe('a line with more than one sentence', () => {
  const { isAddressed: isCalled, isForSomeoneElse } = matcher('Omar Said', 'Lina Haddad');

  it('is for Eara when a later sentence calls it', () => {
    expect(isCalled('Okay, thanks. And Eara, is Omar showing the demo?', true)).toBe(true);
    expect(isCalled('It was fine. And Eara said so.', true)).toBe(false);
  });

  it('is for the colleague it calls, unless it calls Eara too', () => {
    for (const line of [
      'Sorry, one thing first. Omar, did the sync test pass?',
      'While it does that, Omar, are you still okay to show the demo?',
    ]) {
      expect(isForSomeoneElse(line)).toBe(true);
    }
    for (const line of [
      'Can you message Lina, Omar, and Sara?',
      'Omar, thanks. Eara, who owns billing?',
    ]) {
      expect(isForSomeoneElse(line)).toBe(false);
    }
  });
});

it('tells "okay, Eara" from a question that starts that way', () => {
  for (const line of ['Okay, Eara.', 'Great, thanks Eara', 'Thanks, Eara, bye', 'Not now, Eara']) {
    expect(isDismissal(line)).toBe(true);
  }
  for (const line of [
    'Okay Eara, who owns billing?',
    'Okay Eara, show me billing.',
    'Thanks Eara, who owns billing?',
  ]) {
    expect(isDismissal(line)).toBe(false);
  }
});

it('takes the name off a question, and off nothing else', () => {
  expect(withoutName('Hey Eara, who owns it?')).toBe('who owns it?');
  expect(withoutName('Earases are hard to hear.')).toBe('Earases are hard to hear.');
  expect(withoutName('Era, yes please.')).toBe('yes please.');
  expect(withoutName('Era of cheap models is over.')).toBe('Era of cheap models is over.');
  expect(matcher('Ira Cohen').withoutName('Ira, who owns it?')).toBe('Ira, who owns it?');
});

it('takes "never mind" only when that is all they said', () => {
  const { isNeverMind } = matcher();
  for (const line of [
    'Never mind, Era.',
    'Eara, cancel that, please.',
    'Actually, forget it, Eara.',
  ]) {
    expect(isNeverMind(line)).toBe(true);
  }
  for (const line of [
    'Eara, cancel the meeting with Omar.',
    "Forget that Omar owns billing, it's Lina.",
    'Never mind that, who owns billing?',
  ]) {
    expect(isNeverMind(line)).toBe(false);
  }
});
