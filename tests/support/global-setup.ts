import { readDbEnv } from '@db/common/env.ts';
import { withOwner } from '@db/common/owner.ts';
import { migrateDbos } from '@db/migrate/dbos.ts';
import { grantDevLogins } from '@db/migrate/logins.ts';
import { migrateDatabase } from '@db/migrate/migrator.ts';
import pg from 'pg';

// Before the integration tests: their own database (vitest.config.ts points the URLs at
// it), made new and migrated each run. Nothing else connects to it, so a running app or
// worker can't take the tests' rows or jobs, and an edited migration always applies.

export async function setup(): Promise<void> {
  const env = readDbEnv();
  const target = new URL(env.DATABASE_ADMIN_URL);
  const name = decodeURIComponent(target.pathname.slice(1));
  const server = new URL(target);
  server.pathname = '/postgres';

  const client = new pg.Client({ connectionString: server.toString() });
  await client.connect();
  try {
    const database = client.escapeIdentifier(name);
    await client.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${database}`);
  } finally {
    await client.end();
  }

  await withOwner(env.DATABASE_ADMIN_URL, async (db) => {
    const { error } = await migrateDatabase(db, 'latest');
    if (error) throw error;
    await migrateDbos(env.DATABASE_ADMIN_URL);
    await grantDevLogins(db, env);
  });
}
