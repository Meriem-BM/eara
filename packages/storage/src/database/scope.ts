import type { Scope } from '@eara/core';
import { sql, type Transaction } from 'kysely';
import type { DB } from '../generated/db.ts';
import type { Database } from './connect.ts';

// Row-level security reads who is asking from these settings. They last for one transaction, so
// the next person on the same connection never gets them.

/** A transaction that knows its scope. */
export type Tx = Transaction<DB>;

/** Runs `fn` as one person (app_user), who only sees what they may see. */
export function runInScope<T>(db: Database, scope: Scope, fn: (trx: Tx) => Promise<T>): Promise<T> {
  return db.transaction().execute(async (trx) => {
    await sql`SELECT set_config('app.workspace_id', ${scope.workspaceId}, true),
                     set_config('app.person_id', ${scope.personId}, true),
                     set_config('app.listener_ids', ${listenerSetting(scope)}, true)`.execute(trx);
    // The contacts merged into them too. A second query, because reading people needs the scope.
    await sql`SELECT set_config('app.own_ids', ARRAY(
                SELECT id FROM people WHERE id = ${scope.personId} OR merged_into = ${scope.personId}
              )::text, true)`.execute(trx);
    return fn(trx);
  });
}

/** Runs `fn` for a whole workspace (memory_worker). There is no person, so it sees everything in it. */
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

/** The listeners as a Postgres array, or '' for a person asking alone. */
const listenerSetting = (scope: Scope): string =>
  scope.listenerIds === undefined ? '' : `{${scope.listenerIds.join(',')}}`;
