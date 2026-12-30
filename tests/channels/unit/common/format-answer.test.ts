import { splitText } from '@channels/common/utils/text.ts';
import { formatAnswer } from '@eara/channels';
import type { Answer, MemoryCitation } from '@eara/core';
import { describe, expect, it } from 'vitest';

const cited = (title: string, day: string, quote: string): MemoryCitation => ({
  type: 'record',
  id: '00000000-0000-4000-8000-000000000001',
  quote,
  source: {
    threadId: '00000000-0000-4000-8000-000000000002',
    threadTitle: title,
    occurredAt: new Date(`${day}T10:00:00Z`),
    startMs: null,
    speaker: 'Sara Lindqvist',
  },
});

const answer = (overrides: Partial<Answer> = {}): Answer => ({
  answer: 'We launch on January 20.',
  abstained: false,
  latencyMs: 0,
  citations: [
    cited('Fernway weekly', '2026-01-14', 'moved the launch to January 20'),
    cited('Fernway weekly', '2026-01-14', 'January 20 it is'),
    cited('1:1 Sara + Omar', '2026-01-09', 'launch slips'),
  ],
  ...overrides,
});

describe('answers as each channel shows them', () => {
  it('names each source once, briefly, in the way the chat writes it', () => {
    expect(formatAnswer(answer(), 'slack')).toBe(
      'We launch on January 20.\n\n_From Fernway weekly (Jan 14, 2026) and 1:1 Sara + Omar (Jan 9, 2026)_',
    );
    expect(formatAnswer(answer(), 'discord')).toBe(
      'We launch on January 20.\n\n-# From Fernway weekly (Jan 14, 2026) and 1:1 Sara + Omar (Jan 9, 2026)',
    );
    expect(formatAnswer(answer(), 'telegram')).toBe(
      'We launch on January 20.\n\nFrom Fernway weekly (Jan 14, 2026) and 1:1 Sara + Omar (Jan 9, 2026)',
    );
  });

  it('lists every quote in an email', () => {
    expect(formatAnswer(answer(), 'email')).toBe(
      [
        'We launch on January 20.',
        '',
        'Sources:',
        '1. Fernway weekly, Jan 14, 2026, Sara Lindqvist: "moved the launch to January 20"',
        '2. Fernway weekly, Jan 14, 2026, Sara Lindqvist: "January 20 it is"',
        '3. 1:1 Sara + Omar, Jan 9, 2026, Sara Lindqvist: "launch slips"',
      ].join('\n'),
    );
  });

  it("never quotes our own notes about a memory as someone's words", () => {
    const about = (quote: string) => ({
      ...cited('Fernway weekly', '2026-01-14', quote),
      said: 'I will send it by January 11',
    });
    const mixed = answer({
      citations: [about('Commitment: open, due 2026-01-11.'), about('Lina will send it.')],
    });
    expect(formatAnswer(mixed, 'email').split('Sources:\n')[1]).toBe(
      '1. Fernway weekly, Jan 14, 2026, Sara Lindqvist: "I will send it by January 11"',
    );
  });

  it('shows each web page once, by its link, apart from what came from memory', () => {
    const page = {
      type: 'web',
      url: 'https://stripe.test/pricing',
      quote: '1.5%\na card',
    } as const;
    const mixed = answer({
      citations: [cited('Fernway weekly', '2026-01-14', 'January 20 it is'), page, page],
    });
    expect(formatAnswer(mixed, 'slack')).toBe(
      'We launch on January 20.\n\n_From Fernway weekly (Jan 14, 2026)_\nFrom the web:\nhttps://stripe.test/pricing',
    );
    expect(formatAnswer(mixed, 'email')).toContain('2. https://stripe.test/pricing "1.5% a card"');
  });

  it('says when the conversation behind a memory has been deleted', () => {
    const gone = answer({
      citations: [{ ...cited('', '2026-01-14', 'January 20'), source: null }],
    });
    expect(formatAnswer(gone, 'telegram')).toBe(
      'We launch on January 20.\n\nFrom a conversation since deleted',
    );
    expect(formatAnswer(gone, 'email')).toContain('1. The source has been deleted');
  });

  it('a reply with no sources is just its words; an abstention keeps its own', () => {
    expect(formatAnswer(answer({ answer: 'Hi Sara!', citations: [] }), 'slack')).toBe('Hi Sara!');
    const undecided = answer({
      answer: "I don't have anything on that yet.",
      abstained: true,
      citations: [],
    });
    expect(formatAnswer(undecided, 'telegram')).toBe("I don't have anything on that yet.");
    const silent = answer({ answer: '', abstained: true, citations: [] });
    expect(formatAnswer(silent, 'slack')).toBe("I don't know: nothing I can see answers that.");
  });
});

it('never cuts an emoji in two', () => {
  expect(splitText(`${'a'.repeat(9)}🎉🎉bb`, 10)).toEqual(['a'.repeat(9), '🎉🎉bb']);
});

it('never makes an empty message, which the chat apps refuse', () => {
  const parts = splitText(`${'a'.repeat(10)}\n\n${'b'.repeat(12)}`, 10);
  expect(parts).toEqual(['a'.repeat(10), 'b'.repeat(10), 'bb']);
});
