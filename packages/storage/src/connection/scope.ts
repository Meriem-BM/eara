import type { Scope } from '@eara/core';
import { sql, type Transaction } from 'kysely';
import type { DB } from '../generated/db.ts';
import type { Database } from './db.ts';

/** A transaction with its scope set: an asker's (app_user) or a workspace's (memory_worker). */
export type Tx = Transaction<DB>;

/**
 * Runs `fn` in a transaction where RLS sees `scope`. The settings are
 * transaction-local (set_config(..., true) = SET LOCAL), so they vanish at
 * COMMIT/ROLLBACK and can never leak to the next user of a pooled connection.
 */
export function runInScope<T>(db: Database, scope: Scope, fn: (trx: Tx) => Promise<T>): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await sql`SELECT set_config('app.workspace_id', ${scope.workspaceId}, true),
                     set_config('app.person_id', ${scope.personId}, true),
                     set_config('app.listener_ids', ${listenerSetting(scope)}, true)`.execute(trx);
    return fn(trx);
  });
}

/** Postgres array text, or '' for none (which app_listener_ids() reads as null). */
const listenerSetting = (scope: Scope): string =>
  scope.listenerIds === undefined ? '' : `{${scope.listenerIds.join(',')}}`;

/**
 * Same, for the memory_worker connection: one workspace, no person. The worker's
 * policies key on the workspace only, so it sees every audience in it.
 */
export function runInSystemScope<T>(
  db: Database,
  workspaceId: string,
  fn: (trx: Tx) => Promise<T>,
): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await sql`SELECT set_config('app.workspace_id', ${workspaceId}, true)`.execute(trx);
    return fn(trx);
  });
}
