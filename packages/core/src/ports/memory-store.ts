import type { Scope } from '../domain/conversation.ts';

/**
 * A transaction whose reads are filtered by Postgres RLS to what `scope.personId`
 * may see. Query methods are added one per real need as the read path lands;
 * there is deliberately no generic query escape hatch.
 */
export interface ScopedTx {
  readonly scope: Scope;
}

/** The asker-facing store. Every user-data read happens inside `withScope`. */
export interface MemoryStore {
  withScope<T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>): Promise<T>;
}
