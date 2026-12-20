import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Kysely } from 'kysely';
import { FileMigrationProvider, type MigrationResultSet, Migrator } from 'kysely/migration';

/**
 * Runs db/migrations with Kysely's Migrator (https://kysely.dev/docs/migrations): each
 * migration runs in a transaction, parallel runs are serialised by a lock table, and
 * applied migrations are tracked by name in kysely_migration.
 */
export function migrateDatabase(
  db: Kysely<unknown>,
  direction: 'latest' | 'down',
): Promise<MigrationResultSet> {
  const migrator = new Migrator({
    db,
    provider: new FileMigrationProvider({
      fs,
      path,
      migrationFolder: path.join(import.meta.dirname, '../migrations'),
    }),
  });
  return direction === 'down' ? migrator.migrateDown() : migrator.migrateToLatest();
}
