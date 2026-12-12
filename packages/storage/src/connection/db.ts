import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from '../generated/db.ts';

export type Database = Kysely<DB>;

export interface DatabaseOptions {
  /** Pool size; tests use 1 to prove scope settings don't survive on a reused connection. */
  maxConnections?: number;
}

/**
 * Connects as whatever role the URL names. The app passes the app_user URL for
 * asker reads and the memory_worker URL for the system store, never the owner.
 */
export function createDatabase(connectionString: string, options: DatabaseOptions = {}): Database {
  return new Kysely<DB>({
    dialect: new PostgresDialect({
      pool: new pg.Pool({ connectionString, max: options.maxConnections ?? 10 }),
    }),
  });
}
