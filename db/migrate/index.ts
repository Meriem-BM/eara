import { promises as fs } from 'node:fs';
import path from 'node:path';
import { FileMigrationProvider, Migrator } from 'kysely/migration';
import { readDbEnv } from '../common/env.ts';
import { withOwner } from '../common/owner.ts';
import { grantDevLogins } from './logins.ts';

// `pnpm db:migrate [down]` with Kysely's Migrator (https://kysely.dev/docs/migrations):
// each migration runs in a transaction, parallel runs are serialised by a lock table,
// and applied migrations are tracked by name in kysely_migration.

const env = readDbEnv();
const direction = process.argv[2] === 'down' ? 'down' : 'latest';

await withOwner(env.DATABASE_ADMIN_URL, async (db) => {
  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: path.join(import.meta.dirname, '../migrations'),
    }),
  });
  const { error, results } =
    direction === 'down' ? await migrator.migrateDown() : await migrator.migrateToLatest();

  for (const result of results ?? []) {
    const done = result.direction === 'Up' ? 'applied' : 'reverted';
    if (result.status === 'Success') console.log(`migration "${result.migrationName}" ${done}`);
    if (result.status === 'Error') console.error(`migration "${result.migrationName}" failed`);
  }
  if (error) throw error;

  if (direction === 'latest' && env.NODE_ENV !== 'production') await grantDevLogins(db, env);
});
console.log(direction === 'down' ? 'reverted the last migration' : 'migrations up to date');
