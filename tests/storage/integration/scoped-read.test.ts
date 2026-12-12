import type { Scope, ScopedTx } from '@eara/core';
import { createDatabase, type Database } from '@storage/db.ts';
import { runInScope } from '@storage/scope.ts';
import { createPgScopedStore } from '@storage/scoped-store.ts';
import { nearestEpisodesFor } from '@storage/scoped-tx/episodes.ts';
import { pgScopedTx } from '@storage/scoped-tx/index.ts';
import { nearestRecordsFor } from '@storage/scoped-tx/record-search.ts';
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
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// The read side of the asker's scope runs as app_user: these are RLS tests. Never
// skip, never delete.

let app: Database;
let worker: Database;

const asSara: Scope = { workspaceId: sys.workspace, personId: sys.sara };
const asLina: Scope = { workspaceId: sys.workspace, personId: sys.lina };
const outsiderInFernway: Scope = { workspaceId: sys.workspace, personId: sys.outsider };
const read = <T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>) =>
  createPgScopedStore(app).withScope(scope, fn);

const later = new Date('2026-11-20T10:00:00Z');
const r = {
  sharedThread: id(6001),
  privateThread: id(6002),
  sharedEpisode: id(6011),
  privateEpisode: id(6012),
  v1: id(6021),
  v2: id(6022),
  chain: id(6029),
  entity: id(6031),
};

/**
 * A launch decision from a shared meeting (v1), changed in Sara's private meeting
 * (v2 supersedes v1 and closes it). Lina was never told.
 */
async function seedLaunchMovedPrivately() {
  await createPgSystemStore(worker).withSystemScope(sys.workspace, async (tx) => {
    await tx.insertThread(newThread(r.sharedThread, sys.sharedSet));
    await tx.insertThread({ ...newThread(r.privateThread, sys.privateSet), title: 'Sara 1:1' });
    await tx.insertEpisodes([
      newEpisode(r.sharedEpisode, r.sharedThread, sys.sharedSet, 'Sara: we launch on December 15.'),
      {
        ...newEpisode(
          r.privateEpisode,
          r.privateThread,
          sys.privateSet,
          'Sara: moving launch to January 20.',
        ),
        occurredAt: later,
      },
    ]);
    await tx.createEntity({
      id: r.entity,
      kind: 'client',
      canonicalName: 'Fernway',
      embedding: vector(0, 0, 1),
      createdAt: at,
    });
    await tx.insertRecord(
      newRecord(r.v1, r.sharedEpisode, {
        chainId: r.chain,
        content: 'The launch is on 2026-12-15.',
        embedText: 'decision: launch date december',
        embedding: vector(1, 0),
        entityIds: [r.entity],
      }),
    );
    await tx.insertRecord(
      newRecord(r.v2, r.privateEpisode, {
        chainId: r.chain,
        version: 2,
        audienceSetId: sys.privateSet,
        content: 'The launch moved to 2027-01-20.',
        embedText: 'decision: launch date january',
        embedding: vector(1, 0.1),
        validFrom: later,
        recordedAt: later,
        entityIds: [r.entity],
      }),
    );
    await tx.closeRecord(r.v1, later);
    await tx.addEdge({
      fromId: r.v2,
      toId: r.v1,
      kind: 'supersedes',
      createdBy: 'resolve@test',
      confidence: 0.9,
      recordedAt: later,
    });
  });
  await withAdmin((client) =>
    client.query(
      `INSERT INTO entity_aliases (workspace_id, entity_id, alias) VALUES ($1, $2, 'FW')`,
      [sys.workspace, r.entity],
    ),
  );
}

beforeAll(async () => {
  app = createDatabase(testEnv.DATABASE_URL, { maxConnections: 2 });
  worker = createDatabase(testEnv.DATABASE_WORKER_URL, { maxConnections: 2 });
});

beforeEach(async () => {
  await seedSystemFixtures();
  await seedLaunchMovedPrivately();
});

afterAll(async () => {
  await app.destroy();
  await worker.destroy();
  await removeSystemFixtures();
  // The recall test's 200 rows may have been auto-analyzed; refresh the statistics
  // so later files' EXPLAIN checks plan against the tables as they now are.
  await withAdmin((client) => client.query('ANALYZE records, episodes'));
});

const vectorHits = (tx: ScopedTx, asOf: Date | null = null) =>
  tx
    .searchRecordsByVector({ embedding: vector(1, 0), asOf, limit: 10 })
    .then((hits) => hits.map((hit) => hit.record.id));
const textHits = (tx: ScopedTx, text: string) =>
  tx
    .searchRecordsByText({ text, asOf: null, limit: 10 })
    .then((records) => records.map((record) => record.id));

describe('ScopedTx record search: current for the asker', () => {
  it('shows Sara the private v2 and Lina the v1 it closed, without hinting at v2', async () => {
    expect(await read(asSara, (tx) => vectorHits(tx))).toEqual([r.v2]);
    expect(await read(asLina, (tx) => vectorHits(tx))).toEqual([r.v1]);
    expect(await read(asSara, (tx) => textHits(tx, 'launch'))).toEqual([r.v2]);
    expect(await read(asLina, (tx) => textHits(tx, 'launch'))).toEqual([r.v1]);
  });

  it("never finds v2's words for Lina", async () => {
    expect(await read(asLina, (tx) => textHits(tx, 'january'))).toEqual([]);
    expect(await read(asSara, (tx) => textHits(tx, 'january'))).toEqual([r.v2]);
  });

  it('matches any of the words, and parses user text safely', async () => {
    expect(await read(asLina, (tx) => textHits(tx, 'launch nonexistentword'))).toEqual([r.v1]);
    expect(await read(asLina, (tx) => textHits(tx, `"launch" -' & | ! ):*`))).toEqual([r.v1]);
    expect(await read(asLina, (tx) => textHits(tx, '   '))).toEqual([]);
  });

  it('with asOf, shows the version current then, and nothing recorded later', async () => {
    const before = new Date('2026-11-15T00:00:00Z');
    expect(await read(asSara, (tx) => vectorHits(tx, before))).toEqual([r.v1]);
    expect(await read(asSara, (tx) => vectorHits(tx, new Date('2026-11-01T00:00:00Z')))).toEqual(
      [],
    );
  });

  it('treats a record replaced through a link as not current, only for askers who see the replacement', async () => {
    const kept = id(6023);
    await createPgSystemStore(worker).withSystemScope(sys.workspace, async (tx) => {
      // A separate "keep Dec 15" record in the shared meeting, replaced by Sara's private v2.
      await tx.insertRecord(
        newRecord(kept, r.sharedEpisode, {
          content: 'Keep 2026-12-15 for now.',
          embedding: vector(1, 0.05),
        }),
      );
      await tx.addEdge({
        fromId: r.v2,
        toId: kept,
        kind: 'supersedes',
        createdBy: 'resolve@test',
        confidence: 0.9,
        recordedAt: later,
      });
    });
    expect(await read(asSara, (tx) => vectorHits(tx))).toEqual([r.v2]);
    expect(await read(asSara, (tx) => vectorHits(tx, new Date('2026-11-15T00:00:00Z')))).toEqual([
      r.v1,
      kept,
    ]);
    // Lina can't see v2, so for her nothing replaced it.
    expect(await read(asLina, (tx) => vectorHits(tx))).toEqual([r.v1, kept]);
    // Not a resolution candidate either, until the replacement is retracted.
    const candidates = () =>
      createPgSystemStore(worker).withSystemScope(sys.workspace, (tx) =>
        tx.findResolutionCandidates({
          entityIds: [],
          embedding: vector(1, 0),
          minSimilarity: 0.5,
          limit: 8,
        }),
      );
    expect((await candidates()).map((record) => record.id)).toEqual([r.v2]);
    await createPgSystemStore(worker).withSystemScope(sys.workspace, (tx) =>
      tx.retractRecord(r.v2, later),
    );
    expect((await candidates()).map((record) => record.id)).toContain(kept);
    expect(await read(asSara, (tx) => vectorHits(tx))).toContain(kept);
  });

  it('never returns a retracted record, not even for a date before the retraction', async () => {
    await createPgSystemStore(worker).withSystemScope(sys.workspace, (tx) =>
      tx.retractRecord(r.v1, later),
    );
    expect(await read(asLina, (tx) => vectorHits(tx, at))).toEqual([]);
    expect(await read(asLina, (tx) => tx.getRecords([r.v1], null))).toEqual([]);
  });

  it('finds records by entity name or alias, ignoring case, only among visible records', async () => {
    const byName = (names: string[]) => (tx: ScopedTx) =>
      tx
        .findRecordsByEntityNames({ names, asOf: null, limit: 10 })
        .then((records) => records.map((record) => record.id));
    expect(await read(asLina, byName(['fernway']))).toEqual([r.v1]);
    expect(await read(asLina, byName(['fw']))).toEqual([r.v1]);
    expect(await read(asSara, byName(['FW']))).toEqual([r.v2]);
    expect(await read(outsiderInFernway, byName(['fernway']))).toEqual([]);
  });

  it('finds records said or held by people, by name or id, only where the asker can see them', async () => {
    const byPeople =
      (names: string[], personIds: string[] = []) =>
      (tx: ScopedTx) =>
        tx
          .findRecordsByPeople({ names, personIds, asOf: null, limit: 10 })
          .then((records) => records.map((record) => record.id));
    // A first name matches the full name; Sara's current view is v2, Lina's is v1.
    expect(await read(asSara, byPeople(['sara']))).toEqual([r.v2]);
    expect(await read(asLina, byPeople(['Sara']))).toEqual([r.v1]);
    expect(await read(asLina, byPeople(['Sara Lindqvist']))).toEqual([r.v1]);
    expect(await read(asLina, byPeople([], [sys.sara]))).toEqual([r.v1]);
    // Part of a word, a wildcard or someone else's name finds nothing.
    expect(await read(asLina, byPeople(['Sar']))).toEqual([]);
    expect(await read(asLina, byPeople(['%']))).toEqual([]);
    expect(await read(asLina, byPeople(['Lina']))).toEqual([]);
    expect(await read(outsiderInFernway, byPeople(['Sara']))).toEqual([]);
  });

  it('finds records from conversations whose title has these words, only visible ones', async () => {
    const byTitle = (titles: string[]) => (tx: ScopedTx) =>
      tx
        .findRecordsByThreadTitles({ titles, asOf: null, limit: 10 })
        .then((records) => records.map((record) => record.id));
    expect(await read(asLina, byTitle(['WEEKLY']))).toEqual([r.v1]);
    expect(await read(asSara, byTitle(['1:1']))).toEqual([r.v2]);
    // Lina wasn't in the 1:1: its title finds nothing for her.
    expect(await read(asLina, byTitle(['1:1']))).toEqual([]);
    expect(await read(asLina, byTitle(['%']))).toEqual([]);
    expect(await read(asLina, byTitle([]))).toEqual([]);
    expect(await read(outsiderInFernway, byTitle(['weekly']))).toEqual([]);
  });

  it('lists records for GET /records, with history only from visible versions', async () => {
    const list = (includeHistory: boolean) => (tx: ScopedTx) =>
      tx
        .listRecords({ kind: 'decision', entityName: 'Fernway', includeHistory, limit: 50 })
        .then((records) => records.map((record) => record.id));
    expect(await read(asLina, list(false))).toEqual([r.v1]);
    expect(await read(asLina, list(true))).toEqual([r.v1]);
    expect(await read(asSara, list(true))).toEqual([r.v2, r.v1]);
  });
});

describe('ScopedTx graph reads', () => {
  const edges = (tx: ScopedTx) =>
    tx.listEdges({ recordIds: [r.v1], kinds: ['supersedes'], asOf: null });

  it('filterCurrent: says which records are current for this asker, without hinting at hidden versions', async () => {
    const both = [r.v1, r.v2];
    expect(await read(asSara, (tx) => tx.filterCurrent(both, null))).toEqual([r.v2]);
    // Lina can't see v2, so v1 is current for her even though v2 closed it.
    expect(await read(asLina, (tx) => tx.filterCurrent(both, null))).toEqual([r.v1]);
    const before = new Date('2026-11-15T00:00:00Z');
    expect(await read(asSara, (tx) => tx.filterCurrent(both, before))).toEqual([r.v1]);
    expect(await read(outsiderInFernway, (tx) => tx.filterCurrent(both, null))).toEqual([]);
    expect(await read(asSara, (tx) => tx.filterCurrent([], null))).toEqual([]);
  });

  it('shows an edge only when both of its records are visible', async () => {
    expect(await read(asSara, edges)).toHaveLength(1);
    expect(await read(asLina, edges)).toEqual([]);
  });

  it('lists chain versions and sources only from what the asker can see', async () => {
    const versions = (tx: ScopedTx) =>
      tx.listChainVersions([r.chain], null).then((records) => records.map((record) => record.id));
    expect(await read(asSara, versions)).toEqual([r.v1, r.v2]);
    expect(await read(asLina, versions)).toEqual([r.v1]);

    const sources = (tx: ScopedTx) =>
      tx.listRecordSources([r.v1, r.v2]).then((all) => all.map((source) => source.episode.id));
    expect(await read(asSara, sources)).toEqual([r.sharedEpisode, r.privateEpisode]);
    expect(await read(asLina, sources)).toEqual([r.sharedEpisode]);
  });

  it('lists only visible threads, and people of the scope workspace', async () => {
    const threads = (tx: ScopedTx) =>
      tx.listVisibleThreads([r.sharedThread, r.privateThread]).then((ts) => ts.map((t) => t.id));
    expect(await read(asLina, threads)).toEqual([r.sharedThread]);
    const people = await read(asLina, (tx) => tx.listPeople([sys.sara, sys.outsider]));
    expect(people.map((person) => person.displayName)).toEqual(['Sara Lindqvist']);
  });
});

describe('ScopedTx episode search', () => {
  it('finds only episodes the asker attended, and none that were deleted', async () => {
    const byVector = (tx: ScopedTx) =>
      tx
        .searchEpisodesByVector({ embedding: vector(1), asOf: null, limit: 10 })
        .then((hits) => hits.map((hit) => hit.episode.id).sort());
    const byText = (tx: ScopedTx) =>
      tx
        .searchEpisodesByText({ text: 'launch', asOf: null, limit: 10 })
        .then((episodes) => episodes.map((episode) => episode.id).sort());
    expect(await read(asSara, byVector)).toEqual([r.sharedEpisode, r.privateEpisode].sort());
    expect(await read(asLina, byVector)).toEqual([r.sharedEpisode]);
    expect(await read(asLina, byText)).toEqual([r.sharedEpisode]);

    await createPgSystemStore(worker).withSystemScope(sys.workspace, (tx) =>
      tx.softDeleteThreadEpisodes(r.sharedThread, later),
    );
    expect(await read(asLina, byVector)).toEqual([]);
    expect(await read(asLina, byText)).toEqual([]);
  });
});

describe('ScopedTx.insertAnswer', () => {
  it("logs the answer as the asker, readable only in the asker's own log", async () => {
    const answerId = id(6091);
    await read(asLina, (tx) =>
      tx.insertAnswer({
        id: answerId,
        surface: 'api',
        question: 'When is the launch?',
        answer: 'December 15.',
        abstained: false,
        recordIds: [r.v1],
        episodeIds: [],
        model: 'answer@test',
        latencyMs: 12.6,
        createdAt: later,
      }),
    );
    const rows = await withAdmin((client) =>
      client.query('SELECT asker_id, record_ids, latency_ms FROM answers WHERE id = $1', [
        answerId,
      ]),
    );
    expect(rows.rows).toEqual([{ asker_id: sys.lina, record_ids: [r.v1], latency_ms: 13 }]);
  });
});

describe('ScopedTx vector search recall under RLS', () => {
  it('fills the limit for Lina even when most nearby records are private', async () => {
    // 200 records with random directions (like real embeddings), 1 in 20 shared.
    // The index's default candidate list (ef_search = 40) then holds about 2 rows
    // Lina may see; only iterative scans keep going until the limit is filled.
    const random = seededRandom(42);
    const randomVector = () => Float32Array.from({ length: 768 }, () => random() - 0.5);
    await seedFiller(200, randomVector);
    const query = randomVector();
    const found = await runInScope(app, asLina, async (trx) => {
      await sql`SET LOCAL enable_seqscan = off`.execute(trx);
      return pgScopedTx(trx, asLina).searchRecordsByVector({
        embedding: query,
        asOf: null,
        limit: 5,
      });
    });
    expect(found).toHaveLength(5);
    const similarities = found.map((hit) => hit.similarity);
    expect(similarities).toEqual([...similarities].sort((a, b) => b - a));
  });
});

/**
 * `count` records and episodes about nothing in particular, 1 in 20 shared with
 * Lina, the rest in Sara's private meeting.
 */
async function seedFiller(count: number, embedding: () => Float32Array) {
  await createPgSystemStore(worker).withSystemScope(sys.workspace, async (tx) => {
    for (let n = 0; n < count; n += 1) {
      const shared = n % 20 === 0;
      const set = shared ? sys.sharedSet : sys.privateSet;
      const episodeId = id(6400 + n);
      await tx.insertEpisodes([
        {
          ...newEpisode(
            episodeId,
            shared ? r.sharedThread : r.privateThread,
            set,
            `Omar: item ${n}`,
          ),
          embedding: embedding(),
        },
      ]);
      await tx.insertRecord(
        newRecord(id(6100 + n), episodeId, { audienceSetId: set, embedding: embedding() }),
      );
    }
  });
}

describe('ScopedTx vector searches use the HNSW indexes', () => {
  type ScopedTransaction = Parameters<Parameters<typeof runInScope>[2]>[0];
  type Explainable = { explain: () => Promise<Record<string, unknown>[]> };

  // Seq scans and sorts off: only an index yielding rows in distance order can serve
  // the query, whatever statistics other test files left. (Text search can't use
  // its GIN index under RLS: see src/text-search.ts.)
  const planFor = (query: (trx: ScopedTransaction) => Explainable) =>
    runInScope(app, asLina, async (trx) => {
      await sql`SET LOCAL enable_seqscan = off`.execute(trx);
      await sql`SET LOCAL enable_sort = off`.execute(trx);
      const plan = await query(trx).explain();
      return plan.map((row) => String(row['QUERY PLAN'])).join('\n');
    });

  it('records, also with asOf, and episodes', async () => {
    expect(
      await planFor((trx) => nearestRecordsFor(trx, sys.workspace, vector(1), null, 30)),
    ).toMatch(/Index Scan using records_vec_current/);
    expect(
      await planFor((trx) => nearestRecordsFor(trx, sys.workspace, vector(1), at, 30)),
    ).toMatch(/Index Scan using records_vec_current/);
    expect(
      await planFor((trx) => nearestEpisodesFor(trx, sys.workspace, vector(1), null, 30)),
    ).toMatch(/Index Scan using episodes_embedding_idx/);
  });
});
