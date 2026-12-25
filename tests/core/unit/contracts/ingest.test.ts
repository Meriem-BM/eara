import { TranscriptInput } from '@eara/core';
import { describe, expect, it } from 'vitest';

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
