import type { Person, Scope, Thread } from '../domain/conversation.ts';

/**
 * A transaction whose reads are filtered by Postgres RLS to what `scope.personId`
 * may see. One method per real need; there is deliberately no generic query
 * escape hatch.
 */
export interface ScopedTx {
  readonly scope: Scope;

  /** A person in the scope's workspace, or null. Used to check the asker belongs there. */
  findPerson(personId: string): Promise<Person | null>;

  /**
   * The thread if the asker is in its audience, else null. "Not visible" and
   * "doesn't exist" are deliberately the same answer, so nothing leaks.
   */
  findVisibleThread(threadId: string): Promise<Thread | null>;
}

/** The asker-facing store. Every user-data read happens inside `withScope`. */
export interface MemoryStore {
  withScope<T>(scope: Scope, fn: (tx: ScopedTx) => Promise<T>): Promise<T>;
}
