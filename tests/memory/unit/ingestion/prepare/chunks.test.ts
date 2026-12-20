import { chunkTurns, estimateTokens, linesOf, turnAt } from '@memory/ingestion/prepare/chunks.ts';
import { describe, expect, it } from 'vitest';

const turn = (speaker: string, startS: number, endS: number, text: string) => ({
  speaker,
  startMs: startS * 1000,
  endMs: endS * 1000,
  text,
});

describe('chunkTurns', () => {
  it('splits at a turn boundary once an episode would pass ~90 seconds', () => {
    const chunks = chunkTurns([
      turn('Sara', 0, 30, 'We ship on Friday.'),
      turn('Lina', 30, 60, 'Agreed.'),
      turn('Sara', 60, 100, 'Net-30 for Fernway.'),
    ]);
    expect(chunks.map((c) => c.content)).toEqual([
      'Sara: We ship on Friday.\nLina: Agreed.',
      'Sara: Net-30 for Fernway.',
    ]);
    expect(chunks.map((c) => [c.startMs, c.endMs])).toEqual([
      [0, 60_000],
      [60_000, 100_000],
    ]);
  });

  it('splits when the token estimate would pass the limit', () => {
    const limits = { maxDurationMs: Number.MAX_SAFE_INTEGER, maxTokens: 10 };
    const twenty = 'x'.repeat(20);
    const chunks = chunkTurns([turn('S', 0, 1, twenty), turn('S', 1, 2, twenty)], limits);
    expect(chunks).toHaveLength(2);
  });

  it('never cuts a turn: an oversized turn becomes its own episode', () => {
    const long = 'word '.repeat(2_000);
    const chunks = chunkTurns([
      turn('Sara', 0, 5, 'Hi.'),
      turn('Lina', 5, 300, long),
      turn('Sara', 300, 301, 'Ok.'),
    ]);
    expect(chunks.map((c) => c.turns.map((t) => t.speaker))).toEqual([
      ['Sara'],
      ['Lina'],
      ['Sara'],
    ]);
    expect(chunks[1]?.content).toBe(`Lina: ${long.trim()}`);
  });

  it('skips turns with no text', () => {
    const chunks = chunkTurns([turn('Sara', 0, 1, '  '), turn('Lina', 1, 2, 'Yes.')]);
    expect(chunks.map((c) => c.content)).toEqual(['Lina: Yes.']);
  });

  it("records each turn's character span inside the episode content", () => {
    const [chunk] = chunkTurns([
      turn('Sara', 0, 4, ' We ship Friday. '),
      turn('Lina', 4, 6, 'Agreed.'),
    ]);
    expect(chunk?.turns.map((t) => chunk.content.slice(t.charStart, t.charEnd))).toEqual([
      'Sara: We ship Friday.',
      'Lina: Agreed.',
    ]);
  });
});

describe('turnAt', () => {
  it('finds the turn containing a character, and nothing on the newline between turns', () => {
    const [chunk] = chunkTurns([turn('Sara', 0, 4, 'One.'), turn('Lina', 4, 6, 'Two.')]);
    if (chunk === undefined) throw new Error('expected a chunk');
    expect(turnAt(chunk, chunk.content.indexOf('Two'))?.speaker).toBe('Lina');
    expect(turnAt(chunk, chunk.content.indexOf('\n'))).toBeUndefined();
  });
});

describe('estimateTokens', () => {
  it('counts about four characters per token, rounding up', () => {
    expect([estimateTokens(''), estimateTokens('abcd'), estimateTokens('abcde')]).toEqual([
      0, 1, 2,
    ]);
  });
});

const start = new Date('2026-11-12T13:00:00Z');

describe('linesOf', () => {
  it('gives each turn of a chunk its time, speaker and text, the text exactly as in the content', () => {
    const [chunk] = chunkTurns([
      { speaker: 'Sara', text: '  We launch on December 1. ', startMs: 61_000, endMs: 64_000 },
      { speaker: 'Lina', text: 'Agreed.', startMs: 65_000, endMs: 66_000 },
    ]);
    if (chunk === undefined) throw new Error('no chunk');
    const lines = linesOf(chunk, start);
    expect(lines).toEqual([
      { at: new Date('2026-11-12T13:01:01Z'), speaker: 'Sara', text: 'We launch on December 1.' },
      { at: new Date('2026-11-12T13:01:05Z'), speaker: 'Lina', text: 'Agreed.' },
    ]);
    for (const line of lines) expect(chunk.content).toContain(line.text);
  });
});
