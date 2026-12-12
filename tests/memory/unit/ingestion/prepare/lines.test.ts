import { chunkTurns } from '@memory/ingestion/prepare/chunk.ts';
import { linesOf } from '@memory/ingestion/prepare/lines.ts';
import { describe, expect, it } from 'vitest';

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
