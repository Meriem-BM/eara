import type { MemoryStore } from '../ports/memory-store.ts';
import type { SystemStore } from '../ports/system-store.ts';
import { inMemoryScopedTx } from './in-memory/scoped-tx.ts';
import { emptyState, type InMemoryState } from './in-memory/state.ts';
import { inMemorySystemTx } from './in-memory/system-tx.ts';

export interface InMemoryStores {
  memoryStore: MemoryStore;
  systemStore: SystemStore;
  /** The shared tables, for seeding existing memory and asserting on writes. */
  state: InMemoryState;
}

/**
 * Both stores over one shared in-memory database. Like a Postgres transaction,
 * a callback that throws leaves no trace: the state is restored to what it was
 * before the call.
 */
export function inMemoryStores(): InMemoryStores {
  const state = emptyState();

  async function transaction<T>(fn: () => Promise<T>): Promise<T> {
    const before = structuredClone(state);
    try {
      return await fn();
    } catch (error) {
      Object.assign(state, before);
      throw error;
    }
  }

  return {
    state,
    memoryStore: {
      withScope: (scope, fn) => transaction(() => fn(inMemoryScopedTx(state, scope))),
    },
    systemStore: {
      withSystemScope: (workspaceId, fn) =>
        transaction(() => fn(inMemorySystemTx(state, workspaceId))),
    },
  };
}
