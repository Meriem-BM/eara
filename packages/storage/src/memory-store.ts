import type { MemoryStore, Scope, ScopedTx } from '@eara/core';
import type { Database } from './db.ts';
import { runInScope } from './scope.ts';

/** MemoryStore over the app_user connection. Query methods land with the read path. */
export function createPgMemoryStore(db: Database): MemoryStore {
  return {
    withScope: <T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>) =>
      runInScope(db, scope, () => fn({ scope })),
  };
}
