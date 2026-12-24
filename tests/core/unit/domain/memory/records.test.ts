import { MemoryRecord } from '@eara/core';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

const id = testUuid;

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
