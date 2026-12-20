import { createCallCache } from '@agent/loop/steps/cache.ts';
import type { ToolOutcome } from '@agent/tools/definition.ts';
import { describe, expect, it } from 'vitest';

const found: ToolOutcome = { ok: true, output: { receipts: [] } };
const call = (input: unknown) => ({ id: 'c1', name: 'search_memory', input });

describe("the run's cache", () => {
  it('serves the same tool and input, not another input, and forgets on clear', () => {
    const cache = createCallCache();
    cache.set(call({ query: 'launch' }), found);
    expect(cache.get({ ...call({ query: 'launch' }), id: 'c2' })).toBe(found);
    expect(cache.get(call({ query: 'owner' }))).toBeUndefined();
    cache.clear();
    expect(cache.get(call({ query: 'launch' }))).toBeUndefined();
  });
});
