import type { Scope, ScopedStore, ScopedTx } from '@eara/core';
import type { Database } from '../connection/db.ts';
import { runInScope } from '../connection/scope.ts';
import { pgScopedTx } from './tx/index.ts';

/** ScopedStore over the app_user connection. */
export function createPgScopedStore(db: Database): ScopedStore {
  return {
    withScope: <T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>) =>
      runInScope(db, scope, (trx) => fn(pgScopedTx(trx, scope))),
  };
}
