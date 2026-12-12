import { withOwner as connect } from '@db/common/owner.ts';
import { createDatabase } from '@eara/storage';
import { type Kysely, sql } from 'kysely';
import pg from 'pg';
import { z } from 'zod';

// The one Postgres every integration test runs on. The URLs are parsed once, here.
// The owner role only seeds rows and reads them back; app_user and memory_worker
// go through the storage adapters with RLS on, like the running app.

export const testEnv = z
  .object({
    DATABASE_ADMIN_URL: z.url(),
    DATABASE_URL: z.url(),
    DATABASE_WORKER_URL: z.url(),
  })
  .parse(process.env);

export const ownerUrl = testEnv.DATABASE_ADMIN_URL;

/** Owner, app_user and memory_worker connections, and one call to close them all. */
export function openDatabases() {
  const owner = createDatabase(testEnv.DATABASE_ADMIN_URL, { maxConnections: 1 });
  const app = createDatabase(testEnv.DATABASE_URL, { maxConnections: 2 });
  const worker = createDatabase(testEnv.DATABASE_WORKER_URL, { maxConnections: 2 });
  const close = async () => {
    await Promise.all([owner.destroy(), app.destroy(), worker.destroy()]);
  };
  return { owner, app, worker, close };
}

/** Raw SQL as the owner, for seeding rows the adapters can't write. */
export async function withAdmin<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: testEnv.DATABASE_ADMIN_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

export const withOwner = <T>(fn: (db: Kysely<unknown>) => Promise<T>) => connect(ownerUrl, fn);

/** Rows per table in a workspace, to compare before and after. */
export function countRows(workspaceId: string) {
  return withOwner(async (db) => {
    const result = await sql<{ people: number; identities: number; records: number }>`
      SELECT (SELECT count(*)::int FROM people WHERE workspace_id = ${workspaceId}) AS people,
             (SELECT count(*)::int FROM identities WHERE workspace_id = ${workspaceId}) AS identities,
             (SELECT count(*)::int FROM records WHERE workspace_id = ${workspaceId}) AS records
    `.execute(db);
    return result.rows[0];
  });
}
