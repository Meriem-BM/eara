import type { MemoryStore, Scope, ScopedTx } from '@eara/core';
import type { Database } from './db.ts';
import { runInScope } from './scope.ts';
import { pgScopedTx } from './scoped-tx.ts';

/** MemoryStore over the app_user connection. */
export function createPgMemoryStore(db: Database): MemoryStore {
  return {
    withScope: <T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>) =>
      runInScope(db, scope, (trx) => fn(pgScopedTx(trx, scope))),
  };
}
