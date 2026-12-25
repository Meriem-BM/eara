import { createDatabase, type Database } from '@storage/database/connect.ts';
import { runInSystemScope } from '@storage/database/scope.ts';
import { testEnv, withAdmin } from '@support/db.ts';
import { ids, removeFixtures, seedFixtures } from '@support/fixtures/rls.ts';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// The channel buffer and the lookups webhooks use before anyone is signed in.
// These are RLS tests: never skip, never mark flaky, never delete.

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

const connectionFor = async (db: Database, ref: string) =>
  (
    await sql<{ connection_id: string; workspace_id: string; owner_id: string }>`
      SELECT * FROM app_connection_for('telegram', ${ref})
    `.execute(db)
  ).rows;

describe('inbound_messages', () => {
  it('is closed to app_user', async () => {
    await expect(sql`SELECT count(*) FROM inbound_messages`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });

  it('shows memory_worker only the scoped workspace', async () => {
    const seen = await runInSystemScope(worker, ids.workspace, (trx) =>
      trx.selectFrom('inbound_messages').select('id').execute(),
    );
    expect(seen.map((row) => row.id)).toEqual([ids.inbound]);
  });

  it('shows memory_worker nothing without a scope', async () => {
    const rows = await sql<{ n: number }>`SELECT count(*)::int AS n FROM inbound_messages`.execute(
      worker,
    );
    expect(rows.rows[0]?.n).toBe(0);
  });
});

describe('app_connection_for', () => {
  it('finds an active link and its owner', async () => {
    expect(await connectionFor(app, 'chat-sara')).toEqual([
      { connection_id: ids.connection, workspace_id: ids.workspace, owner_id: ids.sara },
    ]);
  });

  it('finds nothing for a retired link or an unknown chat', async () => {
    expect(await connectionFor(app, 'chat-old')).toEqual([]);
    expect(await connectionFor(app, 'nobody')).toEqual([]);
  });

  it('finds nothing once the owner has lost their login', async () => {
    await withAdmin((client) =>
      client.query('UPDATE people SET user_id = NULL, role = NULL WHERE id = $1', [ids.outsider]),
    );
    expect(await connectionFor(app, 'chat-other')).toEqual([]);
  });
});

describe('app_member_for_handle', () => {
  const memberFor = async (value: string) =>
    (
      await sql<{ id: string | null }>`
        SELECT app_member_for_handle(${ids.workspace}::uuid, 'telegram', ${value}) AS id
      `.execute(app)
    ).rows[0]?.id;

  it('finds a member by their handle', async () => {
    expect(await memberFor('1001')).toBe(ids.sara);
  });

  it('never returns a contact', async () => {
    expect(await memberFor('1002')).toBeNull();
  });
});

describe('worker-only functions', () => {
  it('refuse app_user', async () => {
    await expect(
      sql`SELECT app_retire_connections('telegram', 'chat-sara')`.execute(app),
    ).rejects.toThrow(/permission denied/);
    await expect(sql`SELECT * FROM app_ready_inbound(now(), 30)`.execute(app)).rejects.toThrow(
      /permission denied/,
    );
  });
});
