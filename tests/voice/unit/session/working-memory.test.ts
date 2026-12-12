import type { MeetingRecord } from '@eara/core';
import { createWorkingMemory } from '@voice/session/working-memory.ts';
import { describe, expect, it } from 'vitest';

const unit = (...values: number[]) => {
  const vector = Float32Array.from(values);
  const norm = Math.hypot(...values);
  return vector.map((value) => value / norm);
};
const loaded = (id: string, content: string, embedding: Float32Array) =>
  ({
    record: { id, content },
    embedding,
    source: {
      threadId: 't',
      threadTitle: 'Weekly',
      occurredAt: new Date(0),
      startMs: 0,
      speaker: null,
    },
  }) as unknown as MeetingRecord;

const launch = loaded('launch', 'Launch moves to January 20.', unit(1, 0, 0));
const pricing = loaded('pricing', 'Pricing stays at 40 a seat.', unit(0.6, 0.8, 0));
const office = loaded('office', 'The office closes in August.', unit(0, 0, 1));
const memory = () =>
  createWorkingMemory({ records: [launch, pricing, office], loadedAt: new Date(0) });

describe('working memory', () => {
  it('forgets at once what the room may no longer see', () => {
    const working = memory();
    working.keepOnly(new Set(['pricing', 'office']));
    expect(working.records().map((item) => item.record.id)).toEqual(['pricing', 'office']);
  });
});
