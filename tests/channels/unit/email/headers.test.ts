import { subjectOf } from '@channels/email/parse/headers.ts';
import { describe, expect, it } from 'vitest';

describe('subject', () => {
  it('reads a subject made to stall the parser in linear time', () => {
    const subject = `re${' '.repeat(80_000)}x`;
    const started = performance.now();
    subjectOf({ subject } as Parameters<typeof subjectOf>[0]);
    expect(performance.now() - started).toBeLessThan(200);
  });
});
