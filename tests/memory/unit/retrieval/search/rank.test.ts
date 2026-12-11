import type { MemoryRecord } from '@eara/core';
import { testUuid } from '@eara/core/testing';
import {
  RELEVANCE_MIN_SIMILARITY,
  rankRecords,
  TOP_RECORDS,
} from '@memory/retrieval/search/rank.ts';
import { describe, expect, it } from 'vitest';
import { plan } from '../../../support/read-harness.ts';

const id = testUuid;
const record = (n: number, overrides: Partial<MemoryRecord> = {}): MemoryRecord => ({
  id: id(n),
  workspaceId: id(0xffff),
  kind: 'decision',
  content: `Record ${n}`,
  attrs: {},
  assertedBy: null,
  heldBy: null,
  commitmentState: null,
  audienceSetId: id(0xfffe),
  chainId: id(n),
  version: 1,
  validFrom: new Date('2026-11-12T13:00:00Z'),
  validTo: null,
  recordedAt: new Date('2026-11-12T13:00:00Z'),
  retractedAt: null,
  confidence: 0.9,
  extractor: 'extract@test',
  ...overrides,
});
const noWindow = { asOf: null, from: null, to: null };
const ids = (records: readonly MemoryRecord[]) => records.map((r) => r.id);

describe('rankRecords', () => {
  it(`keeps the best ${TOP_RECORDS} of the fused searches`, () => {
    const many = Array.from({ length: 20 }, (_, n) => ({ record: record(n), similarity: 0.5 }));
    const { top } = rankRecords({ vector: many, text: [], entity: [] }, plan('x'), noWindow);
    expect(ids(top)).toEqual(ids(many.slice(0, TOP_RECORDS).map((hit) => hit.record)));
  });

  it('boosts records linked to a planned entity, of a planned kind, or in the planned period', () => {
    const [a, b, c] = [record(1), record(2, { kind: 'risk' }), record(3)];
    const hits = {
      vector: [a, b, c].map((r) => ({ record: r, similarity: 0.5 })),
      text: [],
      entity: [],
    };
    expect(ids(rankRecords(hits, plan('x'), noWindow).top)).toEqual(ids([a, b, c]));
    expect(ids(rankRecords({ ...hits, entity: [c] }, plan('x'), noWindow).top)[0]).toBe(c.id);
    expect(ids(rankRecords(hits, plan('x', { kinds: ['risk'] }), noWindow).top)[0]).toBe(b.id);
    const late = record(4, { validFrom: new Date('2026-12-01T00:00:00Z') });
    const period = { asOf: null, from: new Date('2026-11-30T00:00:00Z'), to: null };
    const withLate = { ...hits, vector: [...hits.vector, { record: late, similarity: 0.5 }] };
    expect(ids(rankRecords(withLate, plan('x'), period).top)[0]).toBe(late.id);
  });

  it('counts as relevant only word matches and records close in meaning', () => {
    const [close, far, worded, linked] = [record(1), record(2), record(3), record(4)];
    const { relevantIds } = rankRecords(
      {
        vector: [
          { record: close, similarity: RELEVANCE_MIN_SIMILARITY },
          { record: far, similarity: RELEVANCE_MIN_SIMILARITY - 0.01 },
        ],
        text: [worded],
        entity: [linked],
      },
      plan('x'),
      noWindow,
    );
    expect([...relevantIds].sort()).toEqual([close.id, worded.id].sort());
  });
});
