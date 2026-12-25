import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import type { DB } from '../generated/db.ts';

export type Database = Kysely<DB>;

export interface DatabaseOptions {
  /** Pool size. Tests use 1 to prove that a reused connection keeps nothing of the last scope. */
  maxConnections?: number;
  /** Told the error code when a connection ends from the other side, like a restart. */
  onConnectionLost?: (code: string) => void;
}

/**
 * A query or a transaction that never ends holds its connection and its locks for good.
 * No transaction waits for a model, so none needs longer than this.
 */
const LIMITS = {
  /** To connect, or to get a free connection from the pool. */
  connectionTimeoutMillis: 10_000,
  statement_timeout: 30_000,
  /** Between two queries of one transaction. */
  idle_in_transaction_session_timeout: 60_000,
};

/**
 * Connects as the role in the URL. The app uses app_user for what a person reads and
 * memory_worker for company-wide work, never the owner.
 */
export function createDatabase(connectionString: string, options: DatabaseOptions = {}): Database {
  const pool = new pg.Pool({ connectionString, max: options.maxConnections ?? 10, ...LIMITS });

  // An error nobody listens for ends the process, and neither the pool nor Kysely listens on a
  // connection in use. The pool opens a new one, and a transaction on this one fails by itself.
  pool.on('connect', (client) => {
    client.once('error', (error) => options.onConnectionLost?.(codeOf(error)));
    client.on('error', () => {});
  });
  pool.on('error', () => {});

  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}

/** Asks Postgres for an answer. It reads no table, so it needs no scope. */
export async function pingDatabase(db: Database): Promise<void> {
  await sql`SELECT 1`.execute(db);
}

/** Postgres's own code, or the network's, like ECONNRESET. */
function codeOf(error: Error): string {
  return 'code' in error && typeof error.code === 'string' ? error.code : error.name;
}
