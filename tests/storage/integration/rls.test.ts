import { createDatabase, type Database } from '@storage/connection/db.ts';
import { runInScope, runInSystemScope, type Tx } from '@storage/connection/scope.ts';
import { testEnv } from '@support/db.ts';
import { ids, removeFixtures, scopes, seedFixtures } from '@support/fixtures/rls.ts';
import { testUuid } from '@support/mocks/runtime.ts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// These tests are the proof that one person can't see another's data.
// Never skip, never mark flaky, never delete (AGENTS.md).

// One connection each, so every test also proves scope settings don't survive
// on a reused pooled connection.
let app: Database;
let worker: Database;

beforeAll(async () => {
  await seedFixtures();
  app = createDatabase(testEnv.DATABASE_URL, { maxConnections: 1 });
  worker = createDatabase(testEnv.DATABASE_WORKER_URL, { maxConnections: 1 });
});

afterAll(async () => {
  await app.destroy();
  await worker.destroy();
  await removeFixtures();
});

const USER_DATA_TABLES = [
  'workspaces',
  'people',
  'identities',
  'audience_sets',
  'audience_set_members',
  'connections',
  'threads',
  'episodes',
  'entities',
  'entity_aliases',
  'records',
  'record_sources',
  'record_entities',
  'record_edges',
  'answers',
  'current_records',
  'open_contradictions',
] as const;

/** The agent's log and the hired assistant: app_user's alone, no business of the memory worker. */
const APP_ONLY_TABLES = ['agent_runs', 'agent_steps', 'agent_operations', 'assistants'] as const;

async function countRows(db: Database | Tx, table: string): Promise<number> {
  const result = await sql<{
    n: number;
  }>`SELECT count(*)::int AS n FROM ${sql.table(table)}`.execute(db);
  return result.rows[0]?.n ?? -1;
}

const recordIds = async (trx: Tx) =>
  (await trx.selectFrom('records').select('id').orderBy('id').execute()).map((row) => row.id);

describe('no scope', () => {
  it.each(USER_DATA_TABLES)('app_user sees 0 rows in %s', async (table) => {
    expect(await countRows(app, table)).toBe(0);
  });

  it.each(USER_DATA_TABLES)('memory_worker sees 0 rows in %s', async (table) => {
    expect(await countRows(worker, table)).toBe(0);
  });

  it.each(APP_ONLY_TABLES)('app_user sees 0 rows in %s', async (table) => {
    expect(await countRows(app, table)).toBe(0);
  });

  it.each(APP_ONLY_TABLES)('memory_worker cannot read %s at all', async (table) => {
    await expect(countRows(worker, table)).rejects.toThrow(/permission denied/);
  });

  it('still sees 0 rows on a connection that just ran a scoped transaction', async () => {
    expect(await runInScope(app, scopes.sara, (trx) => countRows(trx, 'records'))).toBeGreaterThan(
      0,
    );
    // The same single connection now reports app.* as '' rather than NULL.
    expect(await countRows(app, 'records')).toBe(0);
    expect(await countRows(app, 'episodes')).toBe(0);
  });

  it('cannot read the users table at all', async () => {
    await expect(countRows(app, 'users')).rejects.toThrow(/permission denied/);
    await expect(countRows(worker, 'users')).rejects.toThrow(/permission denied/);
  });
});

describe('person scope', () => {
  it('Sara sees her private record and the shared one, nothing from another workspace', async () => {
    const seen = await runInScope(app, scopes.sara, recordIds);
    expect(seen).toEqual([ids.privateRecord, ids.sharedRecord]);
  });

  it("Lina can't read Sara's private record, even by id", async () => {
    await runInScope(app, scopes.lina, async (trx) => {
      expect(await recordIds(trx)).toEqual([ids.sharedRecord]);
      const direct = await trx
        .selectFrom('records')
        .select('id')
        .where('id', '=', ids.privateRecord)
        .execute();
      expect(direct).toEqual([]);
    });
  });

  it('Lina sees nothing that would reveal the private meeting exists', async () => {
    await runInScope(app, scopes.lina, async (trx) => {
      const threadIds = (await trx.selectFrom('threads').select('id').execute()).map((r) => r.id);
      expect(threadIds).toEqual([ids.sharedThread]);

      const episodeIds = (await trx.selectFrom('episodes').select('id').execute()).map((r) => r.id);
      expect(episodeIds).toEqual([ids.sharedEpisode]);

      const sources = await trx.selectFrom('record_sources').select('record_id').execute();
      expect(sources.map((r) => r.record_id)).toEqual([ids.sharedRecord]);

      // The edge links a shared record to a private one: hidden.
      expect(await countRows(trx, 'record_edges')).toBe(0);

      const entityNames = (await trx.selectFrom('entities').select('canonical_name').execute()).map(
        (r) => r.canonical_name,
      );
      expect(entityNames).toEqual(['Fernway']);
      const aliases = (await trx.selectFrom('entity_aliases').select('alias').execute()).map(
        (r) => r.alias,
      );
      expect(aliases).toEqual(['FW']);

      const sets = (await trx.selectFrom('audience_sets').select('id').execute()).map((r) => r.id);
      expect(sets).toEqual([ids.sharedSet]);
      const memberships = await trx
        .selectFrom('audience_set_members')
        .select('person_id')
        .execute();
      expect(memberships.map((r) => r.person_id)).toEqual([ids.lina]);

      const current = await trx.selectFrom('current_records').select('id').execute();
      expect(current.map((r) => r.id)).toEqual([ids.sharedRecord]);
    });
  });

  it("Lina can't read Sara's answers", async () => {
    expect(await runInScope(app, scopes.lina, (trx) => countRows(trx, 'answers'))).toBe(0);
    expect(await runInScope(app, scopes.sara, (trx) => countRows(trx, 'answers'))).toBe(1);
  });

  it('Sara sees the cross-audience edge, since she can see both ends', async () => {
    expect(await runInScope(app, scopes.sara, (trx) => countRows(trx, 'record_edges'))).toBe(1);
  });

  it("a member sees their own workspace's assistant and never another's", async () => {
    await runInScope(app, scopes.sara, async (trx) => {
      expect(await trx.selectFrom('assistants').select(['workspace_id', 'name']).execute()).toEqual(
        [{ workspace_id: ids.workspace, name: 'Eara' }],
      );
    });
  });

  it('a person pointed at a workspace they are not in sees no memory', async () => {
    for (const scope of [scopes.outsiderInFernway, scopes.saraInOtherWorkspace]) {
      await runInScope(app, scope, async (trx) => {
        expect(await countRows(trx, 'records')).toBe(0);
        expect(await countRows(trx, 'episodes')).toBe(0);
        expect(await countRows(trx, 'threads')).toBe(0);
      });
    }
  });
});

describe('room scope', () => {
  const room = (personId: string, listenerIds: string[]) => ({
    workspaceId: ids.workspace,
    personId,
    listenerIds,
  });
  const episodeIds = async (trx: Tx) =>
    (await trx.selectFrom('episodes').select('id').orderBy('id').execute()).map((r) => r.id);

  it('shows Sara, with Lina listening, only what Lina may see too', async () => {
    await runInScope(app, room(ids.sara, [ids.sara, ids.lina]), async (trx) => {
      expect(await recordIds(trx)).toEqual([ids.sharedRecord]);
      expect(await episodeIds(trx)).toEqual([ids.sharedEpisode]);
    });
  });

  it('never shows more than the asker sees alone', async () => {
    expect(await runInScope(app, room(ids.lina, [ids.lina, ids.sara]), recordIds)).toEqual([
      ids.sharedRecord,
    ]);
  });

  it('shows nothing when a listener is in no audience', async () => {
    const seen = await runInScope(app, room(ids.sara, [ids.sara, ids.outsider]), recordIds);
    expect(seen).toEqual([]);
  });
});

describe('app_user writes', () => {
  it('cannot write memory: all memory writes go through memory_worker', async () => {
    await expect(
      runInScope(app, scopes.sara, (trx) =>
        trx
          .updateTable('records')
          .set({ content: 'tampered' })
          .where('id', '=', ids.sharedRecord)
          .execute(),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      runInScope(app, scopes.sara, (trx) =>
        trx.deleteFrom('records').where('id', '=', ids.sharedRecord).execute(),
      ),
    ).rejects.toThrow(/permission denied/);
  });

  it('can log its own answer but not one attributed to someone else', async () => {
    const answer = (askerId: string) => ({
      workspace_id: ids.workspace,
      asker_id: askerId,
      surface: 'api',
      question: 'q',
      answer: 'a',
      model: 'answer@test',
    });
    // Rolled back by throwing, so the fixture count above stays stable.
    await expect(
      runInScope(app, scopes.lina, async (trx) => {
        await trx.insertInto('answers').values(answer(ids.lina)).execute();
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    await expect(
      runInScope(app, scopes.lina, (trx) =>
        trx.insertInto('answers').values(answer(ids.sara)).execute(),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe('agent runs', () => {
  const run = (personId: string) => ({
    id: testUuid(7101),
    workspace_id: ids.workspace,
    person_id: personId,
    surface: 'chat',
    origin: 'telegram',
    channel_ref: 'chat-1',
    status: 'running',
    question: 'q',
    model: 'agent@test',
    request_key: 'key-rls',
    created_at: new Date(),
  });

  it("a person never sees another person's agent runs or steps, in the same chat", async () => {
    // Rolled back by throwing, so no run outlives the test.
    await expect(
      runInScope(app, scopes.sara, async (trx) => {
        await trx.insertInto('agent_runs').values(run(ids.sara)).execute();
        await trx
          .insertInto('agent_steps')
          .values({
            run_id: testUuid(7101),
            workspace_id: ids.workspace,
            person_id: ids.sara,
            position: 0,
            kind: 'model',
          })
          .execute();
        expect(await countRows(trx, 'agent_runs')).toBe(1);
        expect(await countRows(trx, 'agent_steps')).toBe(1);
        await sql`SELECT set_config('app.person_id', ${ids.lina}, true)`.execute(trx);
        expect(await countRows(trx, 'agent_runs')).toBe(0);
        expect(await countRows(trx, 'agent_steps')).toBe(0);
        // Nor finds it by its request key, so a retry can never resume someone else's run.
        const found = await trx
          .selectFrom('agent_runs')
          .select('id')
          .where('request_key', '=', 'key-rls')
          .execute();
        expect(found).toEqual([]);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
  });

  it('cannot write a run for someone else', async () => {
    await expect(
      runInScope(app, scopes.lina, (trx) =>
        trx.insertInto('agent_runs').values(run(ids.sara)).execute(),
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe('system scope', () => {
  it('sees every audience in its own workspace and nothing in others', async () => {
    const seen = await runInSystemScope(worker, ids.workspace, recordIds);
    expect(seen).toEqual([ids.privateRecord, ids.sharedRecord]);
    const other = await runInSystemScope(worker, ids.otherWorkspace, recordIds);
    expect(other).toEqual([ids.otherRecord]);
  });

  it('cannot write into another workspace', async () => {
    await expect(
      runInSystemScope(worker, ids.workspace, (trx) =>
        trx
          .insertInto('entities')
          .values({ workspace_id: ids.otherWorkspace, kind: 'topic', canonical_name: 'smuggled' })
          .execute(),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("cannot change another workspace's rows", async () => {
    const updated = await runInSystemScope(worker, ids.workspace, (trx) =>
      trx
        .updateTable('records')
        .set({ content: 'tampered' })
        .where('id', '=', ids.otherRecord)
        .executeTakeFirst(),
    );
    expect(updated.numUpdatedRows).toBe(0n);
  });
});
