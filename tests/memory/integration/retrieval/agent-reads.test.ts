import type { Receipt } from '@eara/core';
import { createMemoryReader } from '@eara/memory';
import { ingestTranscript } from '@memory/ingestion/ingest.ts';
import { meeting, said } from '@support/fixtures/conversations.ts';
import { OMAR, SARA } from '@support/fixtures/people.ts';
import { launchMovedWithoutLina, type ReadHarness, readHarness } from '@support/harnesses/read.ts';
import { people, scopeOf } from '@support/harnesses/write.ts';
import { plan } from '@support/mocks/models.ts';
import { describe, expect, it } from 'vitest';

// What the agent's tools read: memory through the reader, in the asker's scope.

const sara = scopeOf(people.sara);
const lina = scopeOf(people.lina);
const MOVED = 'We moved the launch to January 20.';

const recordSaying = (receipts: readonly Receipt[], text: string) => {
  const found = receipts.find(
    (receipt) => receipt.type === 'record' && receipt.text.includes(text),
  );
  if (found === undefined) throw new Error(`no receipt says "${text}"`);
  return found;
};

async function promisesMade(h: ReadHarness) {
  h.extracts(
    said({
      kind: 'commitment',
      quote: 'I will send the contract by Friday.',
      content: 'Sara will send the contract.',
      speaker: 'Sara Lindqvist',
      heldBy: 'Sara Lindqvist',
      dueDate: '2026-12-18',
    }),
    said({
      kind: 'commitment',
      quote: 'I will update the deck before the holidays.',
      content: 'Omar will update the deck.',
      speaker: 'Omar Said',
      heldBy: 'Omar Said',
      dueDate: '2026-12-30',
    }),
  );
  await ingestTranscript(
    h.deps,
    sara,
    meeting(
      'sync-12-10',
      [SARA, OMAR],
      [
        ['Sara Lindqvist', 'I will send the contract by Friday.'],
        ['Omar Said', 'I will update the deck before the holidays.'],
      ],
      '2026-12-10T13:00:00Z',
    ),
  );
}

describe('reads for the agent', () => {
  it('search with a written plan returns what the asker can see as receipts, without the planner', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    h.plans(() => {
      throw new Error('the planner must not be called');
    });
    const reader = createMemoryReader(h.readDeps);

    const forSara = await reader.search(sara, plan('launch'));
    expect(recordSaying(forSara, MOVED).recordKind).toBe('decision');
    const forLina = await reader.search(lina, plan('launch'));
    expect(forLina.some((receipt) => receipt.text.includes(MOVED))).toBe(false);
  });

  it("cite keeps an exact quote and drops a paraphrase or a record the asker can't see", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    const reader = createMemoryReader(h.readDeps);
    const moved = recordSaying(await reader.search(sara, plan('launch')), MOVED);

    const citations = await reader.cite(sara, [
      { receipt: moved, quote: MOVED },
      { receipt: moved, quote: 'The launch slipped to late January.' },
    ]);
    expect(citations.map((citation) => [citation.id, citation.quote])).toEqual([[moved.id, MOVED]]);
    expect(citations[0]?.source.occurredAt).toEqual(new Date('2026-11-19T13:00:00Z'));
    expect(await reader.cite(lina, [{ receipt: moved, quote: MOVED }])).toEqual([]);
  });

  it('listRecords filters commitments by holder, due date and state', async () => {
    const h = await readHarness();
    await promisesMade(h);
    const reader = createMemoryReader(h.readDeps);

    const due = await reader.listRecords(sara, {
      kind: 'commitment',
      entityName: null,
      includeHistory: false,
      heldBy: { names: ['Sara'], personIds: [] },
      dueBy: new Date('2026-12-20T00:00:00Z'),
      commitmentState: 'open',
    });
    expect(due.map((record) => record.content)).toEqual(['Sara will send the contract.']);
    const lateOnes = await reader.listRecords(sara, {
      kind: 'commitment',
      entityName: null,
      includeHistory: false,
      dueBy: new Date('2026-12-20T00:00:00Z'),
      commitmentState: 'done',
    });
    expect(lateOnes).toEqual([]);
  });

  it("projectState gives a project's current records and its open commitments", async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    await promisesMade(h);
    const reader = createMemoryReader(h.readDeps);

    const state = await reader.projectState(sara, 'launch');
    expect(state.records.map((record) => record.content)).toEqual([MOVED]);
    expect(state.openCommitments.map((record) => record.content).sort()).toEqual([
      'Omar will update the deck.',
      'Sara will send the contract.',
    ]);
    expect(state.contradictions).toEqual([]);
  });

  it('recordCounts counts what each person can see, and a promise as late once its day has passed', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    await promisesMade(h);
    const reader = createMemoryReader(h.readDeps);
    const on = (day: string) => new Date(`${day}T00:00:00Z`);

    const promises = { openCommitments: 2, lateCommitments: 0 };
    expect(await reader.recordCounts(sara, on('2026-12-18'))).toEqual({ current: 3, ...promises });
    expect(await reader.recordCounts(sara, on('2026-12-19'))).toEqual({
      current: 3,
      ...promises,
      lateCommitments: 1,
    });
    // Lina wasn't there when the promises were made: only the launch date she was told.
    expect(await reader.recordCounts(lina, on('2026-12-31'))).toEqual({
      current: 1,
      openCommitments: 0,
      lateCommitments: 0,
    });
  });

  it('recordCounts goes past what one list returns', async () => {
    const h = await readHarness();
    const quote = 'I will call every customer.';
    h.extracts(
      ...Array.from({ length: 201 }, (_, i) =>
        said({
          kind: 'commitment',
          quote,
          content: `Sara will call customer ${i}.`,
          speaker: 'Sara Lindqvist',
          heldBy: 'Sara Lindqvist',
        }),
      ),
    );
    await ingestTranscript(
      h.deps,
      sara,
      meeting('calls', [SARA], [['Sara Lindqvist', quote]], '2026-12-10T13:00:00Z'),
    );

    const counts = await createMemoryReader(h.readDeps).recordCounts(sara, new Date('2026-12-31'));
    expect(counts).toEqual({ current: 201, openCommitments: 201, lateCommitments: 0 });
    // Writing 201 records takes longer on CI than the default limit.
  }, 30_000);

  it('briefingFacts gives the promises due, decisions replaced and open conflicts the asker can see', async () => {
    const h = await readHarness();
    await launchMovedWithoutLina(h);
    await promisesMade(h);
    const budget = 'The budget is 40k.';
    const otherBudget = 'The budget is 35k.';
    h.extracts(said({ quote: budget, speaker: SARA.name }));
    await ingestTranscript(
      h.deps,
      sara,
      meeting('budget-1', [SARA, OMAR], [[SARA.name, budget]], '2026-12-11T13:00:00Z'),
    );
    h.extracts(said({ quote: otherBudget, speaker: OMAR.name }));
    h.resolves((input) => ({
      result: 'contradicts',
      targetId: input.existing.find((record) => record.content === budget)?.id ?? '',
      reason: 'another number',
    }));
    await ingestTranscript(
      h.deps,
      sara,
      meeting('budget-2', [SARA, OMAR], [[OMAR.name, otherBudget]], '2026-12-12T13:00:00Z'),
    );
    const reader = createMemoryReader(h.readDeps);
    const query = { dueBy: new Date('2026-12-20T00:00:00Z'), changedSince: new Date(0) };

    const forSara = await reader.briefingFacts(sara, query);
    expect(forSara.promises.map((record) => record.content)).toEqual([
      'Sara will send the contract.',
    ]);
    expect(forSara.changes.map(({ before, after }) => [before.content, after.content])).toEqual([
      ['We launch on December 15.', MOVED],
    ]);
    expect(forSara.conflicts.map(({ a, b }) => [a.content, b.content])).toEqual([
      [otherBudget, budget],
    ]);
    const later = await reader.briefingFacts(sara, {
      ...query,
      changedSince: new Date('2100-01-01T00:00:00Z'),
    });
    expect(later.changes).toEqual([]);
    // Lina was in none of those meetings, and the launch she knows hasn't changed for her.
    expect(await reader.briefingFacts(lina, query)).toEqual({
      promises: [],
      changes: [],
      conflicts: [],
    });
  });
});
