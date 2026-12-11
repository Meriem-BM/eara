import { loadFixtures } from '@evals/fixtures/load.ts';
import { ingestKey } from '@evals/runner/cache.ts';
import { describe, expect, it } from 'vitest';

const fixtures = loadFixtures();
const versions = { extractor: 'extract@v1/a', resolver: 'resolve@v1/a', embedder: 'embed/a' };

describe('ingestKey', () => {
  it('is stable for the same inputs', () => {
    expect(ingestKey(fixtures, versions)).toBe(ingestKey(fixtures, versions));
  });

  it('changes with any model or prompt version, and with the meetings', () => {
    const key = ingestKey(fixtures, versions);
    expect(ingestKey(fixtures, { ...versions, extractor: 'extract@v3/a' })).not.toBe(key);
    expect(ingestKey(fixtures, { ...versions, resolver: 'resolve@v1/b' })).not.toBe(key);
    expect(ingestKey(fixtures, { ...versions, embedder: 'embed/b' })).not.toBe(key);
    const [first, ...rest] = fixtures.meetings;
    if (first === undefined) throw new Error('fixtures have meetings');
    const edited = { ...fixtures, meetings: [{ ...first, title: 'Renamed' }, ...rest] };
    expect(ingestKey(edited, versions)).not.toBe(key);
  });
});
