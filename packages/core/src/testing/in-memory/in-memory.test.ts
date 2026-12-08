import { describe, expect, it } from 'vitest';
import type { NewEpisode, NewRecord } from '../../domain/write.ts';
import { inMemoryStores } from '../fake-stores.ts';
import { sequentialIds } from '../runtime.ts';

const ids = sequentialIds(1000);
const workspace = ids.uuid();
const otherWorkspace = ids.uuid();
const sara = ids.uuid();
const lina = ids.uuid();
const at = new Date('2026-11-12T13:00:00Z');

const vector = (...values: number[]) =>
  Float32Array.from({ length: 768 }, (_, i) => values[i] ?? 0);

function setup() {
  const stores = inMemoryStores();
  stores.state.people.push(
    {
      id: sara,
      workspaceId: workspace,
      userId: null,
      role: null,
      displayName: 'Sara Lindqvist',
      mergedInto: null,
      createdAt: at,
    },
    {
      id: lina,
      workspaceId: workspace,
      userId: null,
      role: null,
      displayName: 'Lina',
      mergedInto: null,
      createdAt: at,
    },
  );
  stores.state.audienceSets.push(
    { id: 'set-private', workspaceId: workspace, memberHash: 'h-private', memberIds: [sara] },
    { id: 'set-shared', workspaceId: workspace, memberHash: 'h-shared', memberIds: [sara, lina] },
  );
  return stores;
}

const thread = (id: string, audienceSetId: string, externalId = id) => ({
  id,
  channel: 'meeting' as const,
  externalId,
  title: 'Fernway weekly',
  seriesKey: null,
  startedAt: at,
  audienceSetId,
});

const episode = (id: string, threadId: string, audienceSetId: string): NewEpisode => ({
  id,
  threadId,
  channel: 'meeting',
  authorId: null,
  audienceSetId,
  occurredAt: at,
  ingestedAt: at,
  content: `Sara: content of ${id}`,
  contentHash: `hash-${id}`,
  startMs: 0,
  endMs: 1000,
  meta: {},
  embedding: vector(1),
});

const record = (id: string, overrides: Partial<NewRecord> = {}): NewRecord => ({
  id,
  kind: 'decision',
  content: `Record ${id}`,
  attrs: {},
  assertedBy: sara,
  heldBy: null,
  commitmentState: null,
  audienceSetId: 'set-shared',
  chainId: `chain-${id}`,
  version: 1,
  validFrom: at,
  recordedAt: at,
  confidence: 0.9,
  extractor: 'extract@fake',
  embedText: `Record ${id}`,
  embedding: vector(1),
  entityIds: [],
  source: { episodeId: 'ep-1', quote: 'content', charStart: 0, charEnd: 7 },
  ...overrides,
});

describe('in-memory stores: transactions', () => {
  it('leave no trace when the callback throws, like a rolled-back transaction', async () => {
    const { systemStore, state } = setup();
    await expect(
      systemStore.withSystemScope(workspace, async (tx) => {
        await tx.insertThread(thread('t-1', 'set-shared'));
        throw new Error('extraction failed');
      }),
    ).rejects.toThrow('extraction failed');
    expect(state.threads).toEqual([]);
  });

  it('keep what a successful callback wrote', async () => {
    const { systemStore, state } = setup();
    await systemStore.withSystemScope(workspace, (tx) =>
      tx.insertThread(thread('t-1', 'set-shared')),
    );
    expect(state.threads.map((t) => t.id)).toEqual(['t-1']);
  });
});

describe('in-memory SystemTx', () => {
  it('rejects a second thread with the same external id, like the unique constraint', async () => {
    const { systemStore } = setup();
    await expect(
      systemStore.withSystemScope(workspace, async (tx) => {
        await tx.insertThread(thread('t-1', 'set-shared', 'weekly'));
        await tx.insertThread(thread('t-2', 'set-shared', 'weekly'));
      }),
    ).rejects.toThrow('thread already exists');
  });

  it('reuses an audience set with the same member hash', async () => {
    const { systemStore, state } = setup();
    const id = await systemStore.withSystemScope(workspace, (tx) =>
      tx.findOrCreateAudienceSet('set-new', [sara, lina], 'h-shared'),
    );
    expect(id).toBe('set-shared');
    expect(state.audienceSets).toHaveLength(2);
  });

  it('matches people by display name and entities by alias, ignoring case', async () => {
    const { systemStore, state } = setup();
    state.entities.push({
      id: 'e-1',
      workspaceId: workspace,
      kind: 'client',
      canonicalName: 'Fernway',
      description: null,
      mergedInto: null,
      createdAt: at,
      aliases: ['FW'],
      embedding: null,
    });
    await systemStore.withSystemScope(workspace, async (tx) => {
      const people = await tx.findPeopleByDisplayName(['sara lindqvist', 'Nobody']);
      expect(people.map((m) => [m.value, m.person.id])).toEqual([['sara lindqvist', sara]]);
      const entities = await tx.findEntitiesByName(['fw']);
      expect(entities.map((m) => [m.name, m.entity.id])).toEqual([['fw', 'e-1']]);
    });
  });

  it('only offers current records as resolution candidates, best match first', async () => {
    const { systemStore } = setup();
    await systemStore.withSystemScope(workspace, async (tx) => {
      await tx.insertThread(thread('t-1', 'set-shared'));
      await tx.insertEpisodes([episode('ep-1', 't-1', 'set-shared')]);
      await tx.insertRecord(record('close', { embedding: vector(1, 0.1) }));
      await tx.insertRecord(
        record('far-but-same-entity', { embedding: vector(0, 1), entityIds: ['e-1'] }),
      );
      await tx.insertRecord(record('far', { embedding: vector(0, 1) }));
      await tx.insertRecord(record('closed', { embedding: vector(1) }));
      await tx.insertRecord(record('retracted', { embedding: vector(1) }));
      await tx.closeRecord('closed', at);
      await tx.retractRecord('retracted', at);

      const candidates = await tx.findResolutionCandidates({
        entityIds: ['e-1'],
        embedding: vector(1),
        minSimilarity: 0.75,
        limit: 8,
      });
      expect(candidates.map((r) => r.id)).toEqual(['close', 'far-but-same-entity']);
    });
  });

  it('lists every source of a record touched by a thread, and finds the previous live version', async () => {
    const { systemStore } = setup();
    await systemStore.withSystemScope(workspace, async (tx) => {
      await tx.insertThread(thread('t-1', 'set-shared'));
      await tx.insertThread(thread('t-2', 'set-private'));
      await tx.insertEpisodes([
        episode('ep-1', 't-1', 'set-shared'),
        episode('ep-2', 't-2', 'set-private'),
      ]);
      await tx.insertRecord(record('v1', { chainId: 'launch', version: 1 }));
      await tx.insertRecord(record('v2', { chainId: 'launch', version: 2 }));
      await tx.insertRecord(record('v3', { chainId: 'launch', version: 3 }));
      await tx.addRecordSource('v1', { episodeId: 'ep-2', quote: 'q', charStart: 0, charEnd: 1 });
      await tx.retractRecord('v2', at);

      const touched = await tx.listRecordsSourcedFromThread('t-2');
      expect(touched.map((r) => [r.record.id, r.sources.map((s) => s.threadId)])).toEqual([
        ['v1', ['t-1', 't-2']],
      ]);
      expect((await tx.findPreviousVersion('launch', 3))?.id).toBe('v1');
    });
  });

  it('refuses to mark a non-commitment done', async () => {
    const { systemStore } = setup();
    await expect(
      systemStore.withSystemScope(workspace, async (tx) => {
        await tx.insertThread(thread('t-1', 'set-shared'));
        await tx.insertEpisodes([episode('ep-1', 't-1', 'set-shared')]);
        await tx.insertRecord(record('r-1'));
        await tx.markCommitmentDone('r-1');
      }),
    ).rejects.toThrow('only commitments can be done');
  });

  it('never sees another workspace', async () => {
    const { systemStore } = setup();
    await systemStore.withSystemScope(workspace, (tx) =>
      tx.insertThread(thread('t-1', 'set-shared')),
    );
    const seen = await systemStore.withSystemScope(otherWorkspace, (tx) => tx.findThread('t-1'));
    expect(seen).toBeNull();
  });
});

describe('in-memory ScopedTx', () => {
  it('shows a thread only to people in its audience, like the RLS policy', async () => {
    const { systemStore, memoryStore } = setup();
    await systemStore.withSystemScope(workspace, (tx) =>
      tx.insertThread(thread('t-private', 'set-private')),
    );

    const asSara = await memoryStore.withScope({ workspaceId: workspace, personId: sara }, (tx) =>
      tx.findVisibleThread('t-private'),
    );
    const asLina = await memoryStore.withScope({ workspaceId: workspace, personId: lina }, (tx) =>
      tx.findVisibleThread('t-private'),
    );
    const wrongWorkspace = await memoryStore.withScope(
      { workspaceId: otherWorkspace, personId: sara },
      (tx) => tx.findVisibleThread('t-private'),
    );
    expect(asSara?.id).toBe('t-private');
    expect(asLina).toBeNull();
    expect(wrongWorkspace).toBeNull();
  });

  it('finds people only in the scope workspace', async () => {
    const { memoryStore } = setup();
    const here = await memoryStore.withScope({ workspaceId: workspace, personId: sara }, (tx) =>
      tx.findPerson(lina),
    );
    const elsewhere = await memoryStore.withScope(
      { workspaceId: otherWorkspace, personId: sara },
      (tx) => tx.findPerson(lina),
    );
    expect(here?.displayName).toBe('Lina');
    expect(elsewhere).toBeNull();
  });
});
