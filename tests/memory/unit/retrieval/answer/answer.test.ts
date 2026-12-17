import type { Episode, MemoryRecord, RecordEdge, Thread } from '@eara/core';
import { checkAnswer, NOTHING_YET } from '@memory/retrieval/answer/citations.ts';
import { buildItems } from '@memory/retrieval/answer/items.ts';
import type { Retrieval } from '@memory/retrieval/search/retrieve.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { describe, expect, it } from 'vitest';

// Item text and citation checks on a hand-built retrieval, for the cases the
// end-to-end ask tests don't reach.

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
  validFrom: at,
  validTo: null,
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
    const closed = record(10, { validTo: new Date('2026-11-19T13:00:00Z') });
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

describe('checkAnswer', () => {
  const answer = (citations: Array<{ id: string; quote: string }>) => ({
    answer: 'December 15.',
    abstained: false,
    citations,
  });

  it('accepts a quote from the source even when the item text cut it, and points at its turn', () => {
    const r = record(10);
    const found = retrieval([r]);
    const items = buildItems(found).map((item) => ({ ...item, text: 'Decision: launch.' }));
    const checked = checkAnswer(
      answer([{ id: r.id, quote: 'launch on December 15' }]),
      items,
      found,
    );
    expect(checked.citations).toEqual([
      {
        type: 'record',
        id: r.id,
        quote: 'launch on December 15',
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
    const items = buildItems(found);
    expect(
      checkAnswer(answer([{ id: episode.id, quote: 'Transcript excerpt' }]), items, found),
    ).toEqual({
      answer: NOTHING_YET,
      abstained: true,
      citations: [],
    });
    const lina = checkAnswer(answer([{ id: episode.id, quote: 'Agreed.' }]), items, found);
    expect(lina.citations[0]?.source).toMatchObject({ speaker: 'Lina', startMs: 10_000 });
  });

  it('keeps each citation once, and abstains when the model does, citations or not', () => {
    const r = record(10);
    const found = retrieval([r]);
    const items = buildItems(found);
    const twice = { id: r.id, quote: 'December 15' };
    expect(checkAnswer(answer([twice, twice]), items, found).citations).toHaveLength(1);
    expect(checkAnswer({ ...answer([twice]), abstained: true }, items, found).abstained).toBe(true);
  });
});
