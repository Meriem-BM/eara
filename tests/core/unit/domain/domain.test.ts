import { TranscriptInput } from '@core/contracts/ingest.ts';
import { MemoryRecord } from '@core/domain/memory/records.ts';
import { ResolveOutput } from '@core/ports/models/resolver.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

const id = testUuid;

const validTranscript = {
  externalId: 'fernway-weekly-2026-11-12',
  title: 'Fernway weekly',
  seriesKey: 'fernway-weekly',
  startedAt: '2026-11-12T13:00:00Z',
  attendees: [{ name: 'Sara Lindqvist', email: 'sara@fernway.co' }],
  turns: [{ speaker: 'Sara Lindqvist', startMs: 0, endMs: 4200, text: 'Morning all.' }],
};

describe('TranscriptInput', () => {
  it('accepts the documented transcript example', () => {
    expect(TranscriptInput.safeParse(validTranscript).success).toBe(true);
  });

  it('rejects a turn that ends before it starts', () => {
    const result = TranscriptInput.safeParse({
      ...validTranscript,
      turns: [{ speaker: 'Sara Lindqvist', startMs: 5000, endMs: 4200, text: 'x' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a meeting with no attendees or no turns', () => {
    expect(TranscriptInput.safeParse({ ...validTranscript, attendees: [] }).success).toBe(false);
    expect(TranscriptInput.safeParse({ ...validTranscript, turns: [] }).success).toBe(false);
  });

  it('rejects a start time without a timezone', () => {
    expect(
      TranscriptInput.safeParse({ ...validTranscript, startedAt: '2026-11-12T13:00:00' }).success,
    ).toBe(false);
  });
});

describe('MemoryRecord', () => {
  const record = {
    id: id(1),
    workspaceId: id(2),
    kind: 'commitment',
    content: 'Omar will send the revised contract by 2026-11-05.',
    attrs: { dueDate: '2026-11-05', ownerId: id(3), source: 'kept-by-passthrough' },
    assertedBy: id(3),
    heldBy: id(3),
    commitmentState: 'open',
    audienceSetId: id(4),
    chainId: id(5),
    version: 1,
    validFrom: new Date('2026-10-28T10:00:00Z'),
    validTo: null,
    recordedAt: new Date('2026-10-28T11:00:00Z'),
    retractedAt: null,
    confidence: 0.9,
    extractor: 'extract@v1/test',
  };

  it('keeps unknown attrs but validates the known ones', () => {
    const parsed = MemoryRecord.parse(record);
    expect(parsed.attrs['source']).toBe('kept-by-passthrough');
    expect(MemoryRecord.safeParse({ ...record, attrs: { dueDate: 'next friday' } }).success).toBe(
      false,
    );
  });

  it('rejects version 0 and confidence above 1', () => {
    expect(MemoryRecord.safeParse({ ...record, version: 0 }).success).toBe(false);
    expect(MemoryRecord.safeParse({ ...record, confidence: 1.2 }).success).toBe(false);
  });
});

describe('ResolveOutput', () => {
  it('requires a target for every result except new', () => {
    expect(ResolveOutput.safeParse({ result: 'new', reason: 'first mention' }).success).toBe(true);
    expect(ResolveOutput.safeParse({ result: 'supersedes', reason: 'moved' }).success).toBe(false);
    expect(
      ResolveOutput.safeParse({ result: 'supersedes', targetId: id(1), reason: 'moved' }).success,
    ).toBe(true);
  });
});
