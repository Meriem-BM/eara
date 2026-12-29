import type { ExtractedRecord } from '@eara/core';
import { nameKey } from '@eara/core';
import { chunkTurns, turnAt } from '@memory/ingestion/prepare/chunks.ts';
import { checkExtraction } from '@memory/ingestion/prepare/grounding.ts';
import type { ExtractionContext } from '@memory/ingestion/types/grounding.ts';
import { describe, expect, it } from 'vitest';

const [chunk] = chunkTurns([
  { speaker: 'Sara', startMs: 600_000, endMs: 620_000, text: 'We launch on December 1.' },
  { speaker: 'Lina', startMs: 620_000, endMs: 640_000, text: "I'll send the invoice by Friday." },
]);
if (chunk === undefined) throw new Error('expected a chunk');

const people = new Map([
  ['sara', 'person-sara'],
  ['lina', 'person-lina'],
]);
const context: ExtractionContext = {
  chunk,
  batchStart: new Date('2026-11-12T13:00:00Z'),
  knownKeyOf: (name) => people.get(nameKey(name)),
};

const extracted = (overrides: Partial<ExtractedRecord> = {}): ExtractedRecord => ({
  kind: 'decision',
  content: 'The launch is on 2026-12-01.',
  quote: 'We launch on December 1.',
  speaker: 'Sara',
  heldBy: 'group',
  entities: [],
  confidence: 0.9,
  ...overrides,
});

describe('checkExtraction', () => {
  it('accepts a record and locates its quote, speaker, holder and time', () => {
    const { accepted } = checkExtraction(
      [
        extracted({
          kind: 'commitment',
          quote: 'send the invoice',
          speaker: 'lina',
          heldBy: 'Lina',
        }),
      ],
      context,
    );
    const [record] = accepted;
    expect(record && chunk.content.slice(record.charStart, record.charEnd)).toBe(
      'send the invoice',
    );
    expect(record?.assertedBy).toBe('person-lina');
    expect(record?.heldBy).toBe('person-lina');
    // Meeting start + the start of Lina's turn.
    expect(record?.saidAt.toISOString()).toBe('2026-11-12T13:10:20.000Z');
  });

  it('credits a quote to whoever said it', () => {
    const [both] = chunkTurns([
      { speaker: 'Sara', startMs: 0, endMs: 1_000, text: "I'll be there Friday." },
      { speaker: 'Lina', startMs: 1_000, endMs: 2_000, text: "I'll be there Friday." },
      { speaker: 'Sara', startMs: 2_000, endMs: 3_000, text: 'The budget is gone.' },
    ]);
    if (both === undefined) throw new Error('expected a chunk');
    const { accepted } = checkExtraction(
      [
        // Two people said this, and Lina's words come second.
        extracted({ quote: "I'll be there Friday.", speaker: 'Lina' }),
        // Only Sara said this, whatever the model answered.
        extracted({ quote: 'The budget is gone.', speaker: 'Lina' }),
      ],
      { ...context, chunk: both },
    );
    expect(
      accepted.map(({ assertedBy, charStart }) => [assertedBy, turnAt(both, charStart)?.speaker]),
    ).toEqual([
      ['person-lina', 'Lina'],
      ['person-sara', 'Sara'],
    ]);
  });

  it("treats 'group' as the group's position, in any case", () => {
    const { accepted } = checkExtraction([extracted({ heldBy: 'Group' })], context);
    expect(accepted[0]?.heldBy).toBeNull();
  });

  it('drops and counts every record that fails a check', () => {
    const result = checkExtraction(
      [
        extracted({ quote: 'We launch on December 2.' }),
        extracted({ confidence: 0.3 }),
        extracted({ speaker: 'Jonas' }),
        extracted({ heldBy: 'Jonas' }),
        extracted(),
      ],
      context,
    );
    expect(result.accepted).toHaveLength(1);
    expect(result.dropped).toEqual({
      quote_not_in_episode: 1,
      low_confidence: 1,
      unknown_speaker: 1,
      unknown_holder: 1,
    });
  });

  it('keeps the longest sentence when a quote skips one, if the speaker said them all', () => {
    const [chunk] = chunkTurns([
      { speaker: 'Lina', startMs: 0, endMs: 1_000, text: 'Prices go up in May. Energy. For all.' },
      { speaker: 'Sara', startMs: 1_000, endMs: 2_000, text: 'We expected that.' },
    ]);
    if (chunk === undefined) throw new Error('expected a chunk');
    const { accepted, dropped } = checkExtraction(
      [
        extracted({ quote: 'Prices go up in May. For all.', speaker: 'Lina' }),
        extracted({ quote: 'Prices go up in May. For some.', speaker: 'Lina' }),
        extracted({ quote: 'Prices go up in May. We expected that.', speaker: 'Lina' }),
      ],
      { ...context, chunk },
    );
    expect(accepted.map(({ extracted: { quote } }) => quote)).toEqual(['Prices go up in May.']);
    expect(dropped.quote_not_in_episode).toBe(2);
  });

  it('takes only what someone said, never the name in front of it', () => {
    const { accepted } = checkExtraction(
      ['Lina', "Lina: I'll send", "December 1.\nLina: I'll send"].map((quote) =>
        extracted({ quote }),
      ),
      context,
    );
    expect(accepted).toEqual([]);
  });

  it('requires the quote to match exactly, case included', () => {
    const { accepted } = checkExtraction(
      [extracted({ quote: 'we launch on december 1.' })],
      context,
    );
    expect(accepted).toEqual([]);
  });
});
