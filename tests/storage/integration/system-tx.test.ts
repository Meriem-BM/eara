import { createDatabase, type Database } from '@storage/database/connect.ts';
import { runInSystemScope } from '@storage/database/scope.ts';
import { nearestCurrentRecords } from '@storage/memory/writing/records.ts';
import { createPgSystemStore } from '@storage/system.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import {
  at,
  id,
  newEpisode,
  newRecord,
  newThread,
  removeSystemFixtures,
  seededRandom,
  seedSystemFixtures,
  sys,
  vector,
} from '@support/fixtures/storage.ts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

let worker: Database;
const store = () => createPgSystemStore(worker);

beforeAll(async () => {
  await seedSystemFixtures();
  worker = createDatabase(testEnv.DATABASE_WORKER_URL, { maxConnections: 2 });
});

afterAll(async () => {
  await worker.destroy();
  await removeSystemFixtures();
});

describe('transactions', () => {
  it('rolls back everything when the callback throws', async () => {
    await expect(
      store().withSystemScope(sys.workspace, async (tx) => {
        await tx.insertThread(newThread(id(8001), sys.sharedSet));
        throw new Error('extraction failed');
      }),
    ).rejects.toThrow('extraction failed');
    expect(
      await store().withSystemScope(sys.workspace, (tx) => tx.findThread(id(8001))),
    ).toBeNull();
  });

  it('serialises two writers on the same workspace with the advisory lock', async () => {
    const events: string[] = [];
    let releaseFirst = () => {};
    const firstHolds = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstLocked = () => {};
    const firstHasLock = new Promise<void>((resolve) => {
      firstLocked = resolve;
    });

    const first = store().withSystemScope(sys.workspace, async (tx) => {
      await tx.lockWorkspaceForWrite();
      events.push('first locked');
      firstLocked();
      await firstHolds;
      events.push('first done');
    });
    await firstHasLock;
    const second = store().withSystemScope(sys.workspace, async (tx) => {
      await tx.lockWorkspaceForWrite();
      events.push('second locked');
    });
    // Give the second writer time to (wrongly) get the lock before the first commits.
    await new Promise((resolve) => setTimeout(resolve, 200));
    releaseFirst();
    await Promise.all([first, second]);
    expect(events).toEqual(['first locked', 'first done', 'second locked']);
  });
});

describe('people and audiences', () => {
  it('creates a contact with identities, then finds them by identity and by name', async () => {
    await store().withSystemScope(sys.workspace, (tx) =>
      tx.createContact({
        id: id(8101),
        displayName: 'Jonas Berg',
        identities: [{ kind: 'email', value: 'jonas@client.test', confidence: 0.6 }],
        createdAt: at,
      }),
    );
    await store().withSystemScope(sys.workspace, async (tx) => {
      const byEmail = await tx.findPeopleByIdentity('email', [
        'jonas@client.test',
        'nobody@x.test',
      ]);
      expect(byEmail.map((m) => [m.value, m.person.displayName])).toEqual([
        ['jonas@client.test', 'Jonas Berg'],
      ]);
      expect(byEmail[0]?.person.userId).toBeNull();

      const byName = await tx.findPeopleByDisplayName(['SARA LINDQVIST', 'jonas berg']);
      expect(byName.map((m) => m.value).sort()).toEqual(['SARA LINDQVIST', 'jonas berg']);
    });
  });

  it('never finds people from another workspace', async () => {
    const found = await store().withSystemScope(sys.workspace, (tx) =>
      tx.findPeopleByDisplayName(['Outsider']),
    );
    expect(found).toEqual([]);
  });

  it('creates an audience set once per member hash and lists its members', async () => {
    const created = await store().withSystemScope(sys.workspace, (tx) =>
      tx.findOrCreateAudienceSet(id(8201), [sys.sara, sys.lina, id(8101)], 'hash-three'),
    );
    const again = await store().withSystemScope(sys.workspace, (tx) =>
      tx.findOrCreateAudienceSet(id(8202), [sys.sara, sys.lina, id(8101)], 'hash-three'),
    );
    expect(created).toBe(id(8201));
    expect(again).toBe(id(8201));
    const members = await store().withSystemScope(sys.workspace, (tx) =>
      tx.listAudienceMembers(id(8201)),
    );
    expect(members).toEqual([sys.sara, sys.lina, id(8101)].sort());
  });
});

describe('threads and episodes', () => {
  it('stores a thread and its episodes, meta included, and soft-deletes them', async () => {
    const threadId = id(8301);
    await store().withSystemScope(sys.workspace, async (tx) => {
      await tx.insertThread(newThread(threadId, sys.sharedSet, 'weekly-2026-11-12'));
      const episodes = await tx.insertEpisodes([
        newEpisode(id(8302), threadId, sys.sharedSet),
        newEpisode(id(8303), threadId, sys.sharedSet),
      ]);
      expect(episodes.map((e) => e.meta.turns?.[0]?.speaker)).toEqual(['Sara', 'Sara']);
    });
    await store().withSystemScope(sys.workspace, async (tx) => {
      expect((await tx.findThreadByExternalId('meeting', 'weekly-2026-11-12'))?.id).toBe(threadId);
      expect(await tx.eraseEpisodes({ threadId }, at)).toHaveLength(2);
      expect(await tx.eraseEpisodes({ threadId }, at)).toEqual([]);
    });
  });

  it('rejects a second thread with the same external id', async () => {
    await expect(
      store().withSystemScope(sys.workspace, async (tx) => {
        await tx.insertThread(newThread(id(8311), sys.sharedSet, 'dup'));
        await tx.insertThread(newThread(id(8312), sys.sharedSet, 'dup'));
      }),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe('entities', () => {
  it('finds entities by canonical name or alias, ignoring case, and by similarity', async () => {
    await store().withSystemScope(sys.workspace, (tx) =>
      tx.createEntity({
        id: id(8401),
        kind: 'client',
        canonicalName: 'Fernway',
        embedding: vector(1, 0),
        createdAt: at,
      }),
    );
    await withAdmin((client) =>
      client.query(
        `INSERT INTO entity_aliases (workspace_id, entity_id, alias) VALUES ($1, $2, 'FW')`,
        [sys.workspace, id(8401)],
      ),
    );
    await store().withSystemScope(sys.workspace, async (tx) => {
      const byName = await tx.findEntitiesByName(['fernway', 'fw', 'Acme']);
      expect(byName.map((m) => [m.name, m.entity.id]).sort()).toEqual([
        ['fernway', id(8401)],
        ['fw', id(8401)],
      ]);
      expect((await tx.findMostSimilarEntity(vector(0.95, 0.05), 0.85))?.id).toBe(id(8401));
      expect(await tx.findMostSimilarEntity(vector(0, 1), 0.85)).toBeNull();
    });
  });
});

describe('records', () => {
  const threadId = id(8501);
  const episodeA = id(8502);
  const episodeB = id(8503);

  beforeAll(async () => {
    await store().withSystemScope(sys.workspace, async (tx) => {
      await tx.insertThread(newThread(threadId, sys.sharedSet));
      await tx.insertEpisodes([
        newEpisode(episodeA, threadId, sys.sharedSet),
        newEpisode(episodeB, threadId, sys.sharedSet, 'Sara: another episode'),
      ]);
      await tx.createEntity({
        id: id(8504),
        kind: 'project',
        canonicalName: 'Payments',
        embedding: vector(0, 1),
        createdAt: at,
      });
    });
  });

  it('offers only current records as candidates: nearest above the threshold, plus shared entities', async () => {
    await store().withSystemScope(sys.workspace, async (tx) => {
      await tx.insertRecord(
        newRecord(id(8511), episodeA, {
          embedding: vector(1, 0.1),
          attrs: { dueDate: '2026-11-20' },
        }),
      );
      await tx.insertRecord(
        newRecord(id(8512), episodeA, { embedding: vector(0, 1), entityIds: [id(8504)] }),
      );
      await tx.insertRecord(newRecord(id(8513), episodeA, { embedding: vector(0, 1) }));
      await tx.insertRecord(newRecord(id(8514), episodeA, { embedding: vector(1) }));
      await tx.insertRecord(newRecord(id(8515), episodeA, { embedding: vector(1) }));
      await tx.closeRecord(id(8514), at);
      await tx.retractRecord(id(8515), at);
    });
    const candidates = await store().withSystemScope(sys.workspace, (tx) =>
      tx.findResolutionCandidates({
        entityIds: [id(8504)],
        embedding: vector(1),
        minSimilarity: 0.75,
        limit: 8,
      }),
    );
    expect(candidates.map((r) => r.id)).toEqual([id(8511), id(8512)]);
    expect(candidates[0]?.attrs.dueDate).toBe('2026-11-20');
  });

  it('offers equally similar records in the same order, whatever their ids', async () => {
    const entityId = id(8550);
    const offered = await store().withSystemScope(sys.workspace, async (tx) => {
      await tx.createEntity({
        id: entityId,
        kind: 'project',
        canonicalName: 'Equally similar',
        embedding: vector(0, 0, 0, 1),
        createdAt: at,
      });
      for (const [n, content] of ['Call Omar.', 'Call Lina.', 'Call Sara.'].entries()) {
        const record = { content, embedding: vector(0, 0, 0, 1), entityIds: [entityId] };
        await tx.insertRecord(newRecord(id(8551 + n), episodeA, record));
      }
      return tx.findResolutionCandidates({
        entityIds: [entityId],
        embedding: vector(0, 0, 0, 1),
        minSimilarity: 0.75,
        limit: 2,
      });
    });
    expect(offered.map(({ content }) => content)).toEqual(['Call Lina.', 'Call Omar.']);
  });

  it('serves the nearest-records query from the HNSW index', async () => {
    const plan = await runInSystemScope(worker, sys.workspace, async (trx) => {
      // Tiny test tables would always win a seq scan, and depending on the statistics
      // other test files left, a btree scan plus a sort may too. With both off, only
      // an index that yields rows in distance order can serve the query.
      await sql`SET LOCAL enable_seqscan = off`.execute(trx);
      await sql`SET LOCAL enable_sort = off`.execute(trx);
      return nearestCurrentRecords(trx, sys.workspace, {
        embedding: vector(1),
        limit: 8,
      }).explain();
    });
    const text = plan.map((row) => String(row['QUERY PLAN'])).join('\n');
    expect(text).toMatch(/Index Scan using records_vec_current/);
  });

  it('still offers the current record when many closed versions are nearer', async () => {
    // Closed versions stay in the HNSW index (it only leaves out retracted rows),
    // and so do other workspaces' records. 200 of them nearer than the one current
    // record fill the index's default candidate list (ef_search = 40) many times over.
    // Along axis 2, away from the other tests' records (axes 0 and 1).
    const random = seededRandom(3);
    await store().withSystemScope(sys.workspace, async (tx) => {
      for (let n = 0; n < 200; n += 1) {
        const embedding = Float32Array.from({ length: 768 }, () => (random() - 0.5) * 0.02);
        embedding[2] = 1;
        await tx.insertRecord(newRecord(id(8700 + n), episodeA, { embedding }));
        await tx.closeRecord(id(8700 + n), at);
      }
      await tx.insertRecord(newRecord(id(8699), episodeA, { embedding: vector(0, 0, 1, 0.5) }));
    });
    const candidates = await store().withSystemScope(sys.workspace, (tx) =>
      tx.findResolutionCandidates({
        entityIds: [],
        embedding: vector(0, 0, 1),
        minSimilarity: 0.75,
        limit: 8,
      }),
    );
    expect(candidates.map((r) => r.id)).toEqual([id(8699)]);
  });

  it('adds sources and edges once, even when asked twice', async () => {
    await store().withSystemScope(sys.workspace, async (tx) => {
      await tx.insertRecord(newRecord(id(8521), episodeA));
      await tx.insertRecord(newRecord(id(8522), episodeA));
      const source = { episodeId: episodeB, quote: 'another', charStart: 6, charEnd: 13 };
      await tx.addRecordSource(id(8521), source);
      await tx.addRecordSource(id(8521), source);
      const edge = {
        fromId: id(8522),
        toId: id(8521),
        kind: 'contradicts' as const,
        createdBy: 'resolve@test',
        confidence: 0.8,
        recordedAt: at,
      };
      await tx.addEdge(edge);
      await tx.addEdge(edge);
    });
    const counts = await withAdmin(async (client) => {
      const sources = await client.query(
        'SELECT count(*)::int AS n FROM record_sources WHERE record_id = $1',
        [id(8521)],
      );
      const edges = await client.query('SELECT resolved FROM record_edges WHERE from_id = $1', [
        id(8522),
      ]);
      return { sources: sources.rows[0]?.n, edges: edges.rows };
    });
    expect(counts).toEqual({ sources: 2, edges: [{ resolved: false }] });
  });

  it('inserts a done version of a commitment, copying it and sourcing it from the fulfilling quote', async () => {
    const doneAt = new Date('2026-11-20T10:00:00Z');
    const done = await store().withSystemScope(sys.workspace, async (tx) => {
      await tx.insertRecord(
        newRecord(id(8531), episodeA, {
          kind: 'commitment',
          commitmentState: 'open',
          attrs: { dueDate: '2026-11-20' },
          heldBy: sys.lina,
          entityIds: [id(8504)],
        }),
      );
      return tx.insertDoneVersion({
        targetId: id(8531),
        id: id(8533),
        version: 2,
        audienceSetId: sys.privateSet,
        validFrom: doneAt,
        recordedAt: doneAt,
        extractor: 'resolve@test',
        source: { episodeId: episodeB, quote: 'another', charStart: 6, charEnd: 13 },
      });
    });
    expect(done).toMatchObject({
      id: id(8533),
      chainId: id(8531),
      version: 2,
      commitmentState: 'done',
      content: `Record ${id(8531)}`,
      attrs: { dueDate: '2026-11-20' },
      heldBy: sys.lina,
      audienceSetId: sys.privateSet,
      validFrom: doneAt,
      validTo: null,
      extractor: 'resolve@test',
    });
    const copied = await withAdmin(async (client) => {
      const row = await client.query(
        `SELECT (a.embedding = b.embedding) AS same_embedding, a.embed_text = b.embed_text AS same_text
         FROM records a, records b WHERE a.id = $1 AND b.id = $2`,
        [id(8533), id(8531)],
      );
      const entities = await client.query(
        'SELECT entity_id FROM record_entities WHERE record_id = $1',
        [id(8533)],
      );
      const sources = await client.query(
        'SELECT episode_id FROM record_sources WHERE record_id = $1',
        [id(8533)],
      );
      return { ...row.rows[0], entities: entities.rows, sources: sources.rows };
    });
    expect(copied).toEqual({
      same_embedding: true,
      same_text: true,
      entities: [{ entity_id: id(8504) }],
      sources: [{ episode_id: episodeB }],
    });
  });

  it('refuses a done version of anything but a commitment', async () => {
    await expect(
      store().withSystemScope(sys.workspace, async (tx) => {
        await tx.insertRecord(newRecord(id(8532), episodeA));
        await tx.insertDoneVersion({
          targetId: id(8532),
          id: id(8534),
          version: 2,
          audienceSetId: sys.sharedSet,
          validFrom: at,
          recordedAt: at,
          extractor: 'resolve@test',
          source: { episodeId: episodeB, quote: 'another', charStart: 6, charEnd: 13 },
        });
      }),
    ).rejects.toThrow(/target is not a commitment/);
  });

  it("can't touch a record in another workspace", async () => {
    await store().withSystemScope(sys.workspace, (tx) =>
      tx.insertRecord(newRecord(id(8541), episodeA)),
    );
    await expect(
      createPgSystemStore(worker).withSystemScope(sys.otherWorkspace, (tx) =>
        tx.closeRecord(id(8541), at),
      ),
    ).rejects.toThrow(/expected 1 row, got 0/);
  });
});

describe('deleting', () => {
  it('lists every source of the records a thread touched, and walks back a chain', async () => {
    const keptThread = id(8601);
    const deletedThread = id(8602);
    await store().withSystemScope(sys.workspace, async (tx) => {
      await tx.insertThread(newThread(keptThread, sys.sharedSet));
      await tx.insertThread(newThread(deletedThread, sys.privateSet));
      await tx.insertEpisodes([newEpisode(id(8603), keptThread, sys.sharedSet)]);
      await tx.insertEpisodes([newEpisode(id(8604), deletedThread, sys.privateSet)]);
      // Launch chain: v1 from the kept meeting, v2 from the deleted one.
      await tx.insertRecord(newRecord(id(8611), id(8603), { chainId: id(8610), version: 1 }));
      await tx.insertRecord(
        newRecord(id(8612), id(8604), {
          chainId: id(8610),
          version: 2,
          audienceSetId: sys.privateSet,
        }),
      );
      await tx.closeRecord(id(8611), at);
      // A record heard in both meetings.
      await tx.insertRecord(newRecord(id(8613), id(8603)));
      await tx.addRecordSource(id(8613), {
        episodeId: id(8604),
        quote: 'Sara',
        charStart: 0,
        charEnd: 4,
      });
    });

    await store().withSystemScope(sys.workspace, async (tx) => {
      const touched = await tx.listRecordsWithSources({ threadId: deletedThread });
      expect(
        touched.map((t) => [t.record.id, t.sources.map((s) => [s.threadId, s.audienceSetId])]),
      ).toEqual([
        [id(8612), [[deletedThread, sys.privateSet]]],
        [
          id(8613),
          [
            [keptThread, sys.sharedSet],
            [deletedThread, sys.privateSet],
          ],
        ],
      ]);

      await tx.retractRecord(id(8612), at);
      await tx.removeRecordSources(id(8613), [id(8604)]);
      const previous = await tx.findPreviousVersion(id(8610), 2);
      expect(previous?.id).toBe(id(8611));
      await tx.reopenRecord(id(8611));
    });

    const after = await withAdmin(async (client) => ({
      reopened: (await client.query('SELECT valid_to FROM records WHERE id = $1', [id(8611)]))
        .rows[0],
      sources: (
        await client.query('SELECT episode_id FROM record_sources WHERE record_id = $1', [id(8613)])
      ).rows,
    }));
    expect(after).toEqual({ reopened: { valid_to: null }, sources: [{ episode_id: id(8603) }] });
  });
});
