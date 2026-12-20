import type { ExtractedRecord } from '@eara/core';
import { nameKey } from '@memory/ingestion/people/participants.ts';
import { checkExtraction, type ExtractionContext } from '@memory/ingestion/prepare/checks.ts';
import { chunkTurns } from '@memory/ingestion/prepare/chunks.ts';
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
  personIdFor: (name) => people.get(nameKey(name)),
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
    expect(record?.validFrom.toISOString()).toBe('2026-11-12T13:10:20.000Z');
  });

  it("treats 'group' as the group's position, in any case", () => {
    const { accepted } = checkExtraction([extracted({ heldBy: 'Group' })], context);
    expect(accepted[0]?.heldBy).toBeNull();
  });

  it('uses the validFrom the model found when it gave one', () => {
    const { accepted } = checkExtraction(
      [extracted({ validFrom: '2026-11-10T09:00:00Z' })],
      context,
    );
    expect(accepted[0]?.validFrom.toISOString()).toBe('2026-11-10T09:00:00.000Z');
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

  it('requires the quote to match exactly, case included', () => {
    const { accepted } = checkExtraction(
      [extracted({ quote: 'we launch on december 1.' })],
      context,
    );
    expect(accepted).toEqual([]);
  });
});
