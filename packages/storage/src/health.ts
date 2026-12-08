import { sql } from 'kysely';
import type { Database } from './db.ts';

/** Round-trips to Postgres. Touches no table, so it needs no scope. */
export async function pingDatabase(db: Database): Promise<void> {
  await sql`SELECT 1`.execute(db);
}
