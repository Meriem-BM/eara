import type pg from 'pg';
import type { DbEnv } from './env.ts';

/**
 * The migration creates app_user and memory_worker as NOLOGIN so no password ever
 * lives in SQL. Outside production, give them the logins from DATABASE_URL and
 * DATABASE_WORKER_URL. In production, roles are managed by the infrastructure.
 */
export async function grantDevLogins(client: pg.ClientBase, env: DbEnv): Promise<void> {
  if (env.NODE_ENV === 'production') {
    throw new Error('Dev logins must never be granted in production.');
  }
  for (const [url, role] of [
    [env.DATABASE_URL, 'app_user'],
    [env.DATABASE_WORKER_URL, 'memory_worker'],
  ] as const) {
    const { username, password } = new URL(url);
    if (username !== role) {
      throw new Error(`The ${role} URL must connect as ${role}.`);
    }
    if (password === '') {
      throw new Error(`The ${role} URL needs a password.`);
    }
    // ALTER ROLE takes no bind parameters; the role name is a constant and the
    // password is escaped as a literal.
    await client.query(
      `ALTER ROLE ${role} LOGIN PASSWORD ${client.escapeLiteral(decodeURIComponent(password))}`,
    );
  }
}
