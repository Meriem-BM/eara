import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EMBEDDING_DIMS } from '../ports/models.ts';
import { fakeEmbedder } from './fake-embedder.ts';
import { inMemoryMemoryStore, inMemorySystemStore } from './fake-stores.ts';
import { fixedClock, sequentialIds } from './runtime.ts';

const cosine = (a: Float32Array, b: Float32Array) =>
  a.reduce((sum, value, index) => sum + value * (b[index] ?? 0), 0);

describe('sequentialIds', () => {
  it('produces deterministic ids that pass z.uuid()', () => {
    const ids = sequentialIds();
    const first = ids.uuid();
    const second = ids.uuid();
    expect(first).toBe('00000000-0000-4000-8000-000000000001');
    expect(second).toBe('00000000-0000-4000-8000-000000000002');
    expect(z.uuid().safeParse(first).success).toBe(true);
  });
});

describe('fixedClock', () => {
  it('only moves when told to, and never hands out its internal Date', () => {
    const clock = fixedClock(new Date('2026-11-12T13:00:00Z'));
    const read = clock.now();
    read.setUTCFullYear(2000);
    expect(clock.now().toISOString()).toBe('2026-11-12T13:00:00.000Z');
    clock.advanceMs(1500);
    expect(clock.now().toISOString()).toBe('2026-11-12T13:00:01.500Z');
    clock.set(new Date('2026-12-01T00:00:00Z'));
    expect(clock.now().toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
});

describe('fakeEmbedder', () => {
  it('returns unit vectors of the configured size, the same every time', async () => {
    const embedder = fakeEmbedder();
    const [a, again] = await embedder.embed(['Launch moved to Jan 20', 'Launch moved to Jan 20']);
    expect(a).toHaveLength(EMBEDDING_DIMS);
    expect(a).toEqual(again);
    expect(cosine(a ?? new Float32Array(), a ?? new Float32Array())).toBeCloseTo(1, 5);
  });

  it('scores texts with shared words above unrelated ones', async () => {
    const [query, related, unrelated] = await fakeEmbedder().embed([
      'when does the launch happen',
      'the launch moved to January 20',
      'quarterly marketing budget',
    ]);
    const empty = new Float32Array(EMBEDDING_DIMS);
    expect(cosine(query ?? empty, related ?? empty)).toBeGreaterThan(
      cosine(query ?? empty, unrelated ?? empty),
    );
  });

  it('maps text without words to the zero vector instead of NaN', async () => {
    const [vector] = await fakeEmbedder().embed(['...']);
    expect(vector?.every((value) => value === 0)).toBe(true);
  });
});

describe('in-memory stores', () => {
  it('hand the callback the scope it was given', async () => {
    const scope = {
      workspaceId: '00000000-0000-4000-8000-000000000001',
      personId: '00000000-0000-4000-8000-000000000002',
    };
    await expect(inMemoryMemoryStore().withScope(scope, async (tx) => tx.scope)).resolves.toEqual(
      scope,
    );
    await expect(
      inMemorySystemStore().withSystemScope(scope.workspaceId, async (tx) => tx.workspaceId),
    ).resolves.toBe(scope.workspaceId);
  });
});
