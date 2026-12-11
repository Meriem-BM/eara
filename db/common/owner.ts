import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';

/**
 * A connection as the owner role, which bypasses RLS: for migrations, the seed and
 * the evals' inspection only. The running app never connects this way.
 */
export async function withOwner<T>(
  adminUrl: string,
  fn: (db: Kysely<unknown>) => Promise<T>,
): Promise<T> {
  const db = new Kysely<unknown>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: adminUrl, max: 1 }) }),
  });
  try {
    return await fn(db);
  } finally {
    await db.destroy();
  }
}
