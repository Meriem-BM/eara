import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Kysely, PostgresDialect } from 'kysely';
import { FileMigrationProvider, Migrator } from 'kysely/migration';
import pg from 'pg';
import { grantDevLogins } from './dev-roles.ts';
import { readDbEnv } from './env.ts';

// Kysely's Migrator (https://kysely.dev/docs/migrations): each migration runs in a
// transaction, parallel runs are serialised by a lock table, and applied migrations
// are tracked by name in kysely_migration.

const env = readDbEnv();
const pool = new pg.Pool({ connectionString: env.DATABASE_ADMIN_URL });
const db = new Kysely<unknown>({ dialect: new PostgresDialect({ pool }) });

const migrator = new Migrator({
  db,
  provider: new FileMigrationProvider({
    fs,
    path,
    migrationFolder: path.join(import.meta.dirname, 'migrations'),
  }),
});

const direction = process.argv[2] === 'down' ? 'down' : 'latest';
const { error, results } =
  direction === 'down' ? await migrator.migrateDown() : await migrator.migrateToLatest();

for (const result of results ?? []) {
  if (result.status === 'Success') {
    console.log(
      `migration "${result.migrationName}" ${result.direction === 'Up' ? 'applied' : 'reverted'}`,
    );
  } else if (result.status === 'Error') {
    console.error(`migration "${result.migrationName}" failed`);
  }
}

if (error) {
  await db.destroy();
  console.error('failed to migrate');
  throw error;
}

if (direction === 'latest' && env.NODE_ENV !== 'production') {
  const client = await pool.connect();
  try {
    await grantDevLogins(client, env);
  } finally {
    client.release();
  }
}
console.log(direction === 'down' ? 'reverted the last migration' : 'migrations up to date');
await db.destroy();
