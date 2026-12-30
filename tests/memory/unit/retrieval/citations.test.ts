import type { Episode, MemoryRecord, RecordEdge, Thread } from '@eara/core';
import { verifyCitations } from '@memory/retrieval/citations.ts';
import { buildItems } from '@memory/retrieval/search/items.ts';
import type { Retrieval } from '@memory/retrieval/types/search.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

// Item text and citation checks on a hand-built retrieval, for the cases the
// search tests on Postgres don't reach.

const id = testUuid;
const at = new Date('2026-11-12T13:00:00Z');
const thread: Thread = {
  id: id(1),
  workspaceId: id(0xff),
  channel: 'meeting',
  externalId: 'weekly',
  title: 'Fernway weekly',
  seriesKey: null,
  startedAt: at,
  audienceSetId: id(0xfe),
  sharedWithCompany: false,
};
const episode: Episode = {
  id: id(2),
  workspaceId: id(0xff),
  threadId: thread.id,
  channel: 'meeting',
  authorId: null,
  audienceSetId: id(0xfe),
  occurredAt: at,
  ingestedAt: at,
  content: 'Sara: We launch on December 15.\nLina: Agreed.',
  contentHash: 'h',
  startMs: 0,
  endMs: 20_000,
  meta: {
    turns: [
      { speaker: 'Sara', personId: null, startMs: 0, endMs: 10_000, charStart: 0, charEnd: 31 },
      {
        speaker: 'Lina',
        personId: null,
        startMs: 10_000,
        endMs: 20_000,
        charStart: 32,
        charEnd: 44,
      },
    ],
  },
  deletedAt: null,
};
const record = (n: number, overrides: Partial<MemoryRecord> = {}): MemoryRecord => ({
  id: id(n),
  workspaceId: id(0xff),
  kind: 'decision',
  content: 'The launch is on 2026-12-15.',
  attrs: {},
  assertedBy: null,
  heldBy: null,
  commitmentState: null,
  audienceSetId: id(0xfe),
  chainId: id(n),
  version: 1,
  saidAt: at,
  closedAt: null,
  recordedAt: at,
  retractedAt: null,
  confidence: 0.9,
  extractor: 'extract@test',
  ...overrides,
});

function retrieval(records: MemoryRecord[], extra: Partial<Retrieval> = {}): Retrieval {
  return {
    ranked: records,
    related: [],
    relevantIds: new Set(records.map((r) => r.id)),
    edges: [],
    episodes: [],
    sources: records.map((r) => ({
      recordId: r.id,
      quote: 'We launch on December 15.',
      charStart: 6,
      charEnd: 31,
      episode,
    })),
    threads: new Map([[thread.id, thread]]),
    people: new Map(),
    ...extra,
  };
}

describe('buildItems', () => {
  it('never mentions valid_to: a version closed by something not retrieved reads as current', () => {
    const closed = record(10, { closedAt: new Date('2026-11-19T13:00:00Z') });
    const [item] = buildItems(retrieval([closed]));
    expect(item?.text).toBe(
      [
        'Decision: The launch is on 2026-12-15.',
        'Recorded on 2026-11-12 in "Fernway weekly".',
        'Held by: the group.',
        'Quote: "We launch on December 15."',
      ].join('\n'),
    );
  });

  it('describes links in both directions and flags unresolved contradictions', () => {
    const [a, b] = [record(10), record(11, { kind: 'claim', content: 'We ship Dec 1.' })];
    const edge: RecordEdge = {
      fromId: b.id,
      toId: a.id,
      kind: 'contradicts',
      createdBy: 'resolve@test',
      confidence: 0.8,
      resolved: false,
      recordedAt: at,
    };
    const items = buildItems(retrieval([a, b], { edges: [edge] }));
    expect(items[0]?.text).toContain(`Contradicted by ${b.id} (not resolved).`);
    expect(items[1]?.text).toContain(`Contradicts ${a.id} (not resolved).`);
  });

  it('shows commitments with their state and due date', () => {
    const commitment = record(10, {
      kind: 'commitment',
      commitmentState: 'open',
      attrs: { dueDate: '2026-12-01' },
    });
    expect(buildItems(retrieval([commitment]))[0]?.text).toContain(
      'Commitment: open, due 2026-12-01.',
    );
  });
});

describe('verifyCitations', () => {
  it('gives the words that were said when the quote is one of our lines about them', () => {
    const found = retrieval([record(10, { kind: 'commitment', commitmentState: 'open' })]);
    const [item] = buildItems(found);
    if (item === undefined) throw new Error('nothing built');
    const citing = (quote: string) => verifyCitations([{ item, quote }], found)[0];
    expect(citing('Commitment: open.')).toMatchObject({ said: 'We launch on December 15.' });
    expect(citing('launch on December 15')).not.toHaveProperty('said');
  });

  it('accepts a quote from the source even when the item text cut it, and points at its turn', () => {
    const r = record(10);
    const item = { id: r.id, type: 'record' as const, text: 'Decision: launch.' };
    const quote = 'launch on December 15';
    expect(verifyCitations([{ item, quote }], retrieval([r]))).toEqual([
      {
        type: 'record',
        id: r.id,
        quote,
        source: {
          threadId: thread.id,
          threadTitle: 'Fernway weekly',
          occurredAt: at,
          startMs: 0,
          speaker: 'Sara',
        },
      },
    ]);
  });

  it('rejects an episode quote taken from the item header rather than the transcript', () => {
    const found = retrieval([], { episodes: [episode] });
    const [item] = buildItems(found);
    if (item === undefined) throw new Error('no item');
    expect(verifyCitations([{ item, quote: 'Transcript excerpt' }], found)).toEqual([]);
    const [lina] = verifyCitations([{ item, quote: 'Agreed.' }], found);
    expect(lina?.source).toMatchObject({ speaker: 'Lina', startMs: 10_000 });
  });

  it('keeps each citation once', () => {
    const found = retrieval([record(10)]);
    const [item] = buildItems(found);
    if (item === undefined) throw new Error('no item');
    const twice = { item, quote: 'December 15' };
    expect(verifyCitations([twice, twice], found)).toHaveLength(1);
  });
});
