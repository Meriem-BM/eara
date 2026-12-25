import type { MemoryRecord } from '@eara/core';
import {
  fuseRankings,
  RELEVANCE_MIN_SIMILARITY,
  rankRecords,
  TOP_RECORDS,
} from '@memory/retrieval/search/rank.ts';
import { plan } from '@support/mocks/models.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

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
const noHits = { vector: [], text: [], entity: [], people: [], conversation: [] };
const ids = (records: readonly MemoryRecord[]) => records.map((r) => r.id);

describe('rankRecords', () => {
  it(`keeps the best ${TOP_RECORDS} of the fused searches`, () => {
    const many = Array.from({ length: 20 }, (_, n) => ({ record: record(n), similarity: 0.5 }));
    const { top } = rankRecords({ ...noHits, vector: many }, plan('x'), noWindow);
    expect(ids(top)).toEqual(ids(many.slice(0, TOP_RECORDS).map((hit) => hit.record)));
  });

  it('boosts records linked to a planned entity, of a planned kind, or in the planned period', () => {
    const [a, b, c] = [record(1), record(2, { kind: 'risk' }), record(3)];
    const hits = { ...noHits, vector: [a, b, c].map((r) => ({ record: r, similarity: 0.5 })) };
    expect(ids(rankRecords(hits, plan('x'), noWindow).top)).toEqual(ids([a, b, c]));
    expect(ids(rankRecords({ ...hits, entity: [c] }, plan('x'), noWindow).top)[0]).toBe(c.id);
    expect(ids(rankRecords(hits, plan('x', { kinds: ['risk'] }), noWindow).top)[0]).toBe(b.id);
    const late = record(4, { validFrom: new Date('2026-12-01T00:00:00Z') });
    const period = { asOf: null, from: new Date('2026-11-30T00:00:00Z'), to: null };
    const withLate = { ...hits, vector: [...hits.vector, { record: late, similarity: 0.5 }] };
    expect(ids(rankRecords(withLate, plan('x'), period).top)[0]).toBe(late.id);
  });

  it('boosts records by a person the question names, or from a conversation it names', () => {
    const [a, b, c] = [record(1), record(2), record(3)];
    const hits = { ...noHits, vector: [a, b, c].map((r) => ({ record: r, similarity: 0.5 })) };
    expect(ids(rankRecords({ ...hits, people: [c] }, plan('x'), noWindow).top)[0]).toBe(c.id);
    expect(ids(rankRecords({ ...hits, conversation: [b] }, plan('x'), noWindow).top)[0]).toBe(b.id);
  });

  it('lifts the commitment by the named person in the named meeting into the top, even when search missed it', () => {
    const others = Array.from({ length: 20 }, (_, n) => ({
      record: record(n, { kind: 'commitment' }),
      similarity: 0.6,
    }));
    const target = record(99, { kind: 'commitment' });
    const sameMeeting = { ...noHits, vector: others, conversation: [target] };
    const commitments = plan('x', { kinds: ['commitment'] });
    expect(
      rankRecords({ ...sameMeeting, people: [target] }, commitments, noWindow).top[0]?.id,
    ).toBe(target.id);
    // The same person's commitment from another meeting, which search did find, may come first.
    const another = others[5]?.record ?? target;
    const { top } = rankRecords(
      { ...sameMeeting, people: [target, another] },
      commitments,
      noWindow,
    );
    expect(ids(top.slice(0, 3))).toContain(target.id);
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
        people: [],
        conversation: [],
      },
      plan('x'),
      noWindow,
    );
    expect([...relevantIds].sort()).toEqual([close.id, worded.id].sort());
  });
});

describe('fuseRankings', () => {
  const fused = (...lists: string[][]) =>
    fuseRankings(lists.map((list) => list.map((name) => ({ id: name })))).map((item) => item.id);

  it('puts an item found by several lists above one that is first in a single list', () => {
    expect(fused(['a', 'b', 'c'], ['c', 'b'], ['b'])).toEqual(['b', 'c', 'a']);
    expect(fused(['a', 'b'], ['b'])).toEqual(['b', 'a']);
  });

  it('keeps the first one seen on a tie, and handles empty lists', () => {
    expect(fused(['a'], ['b'])).toEqual(['a', 'b']);
    expect(fused([], [])).toEqual([]);
  });
});
