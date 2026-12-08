import type { Scope } from '../domain/conversation.ts';
import type { MemoryStore } from '../ports/memory-store.ts';
import type { SystemStore } from '../ports/system-store.ts';

/**
 * In-memory stores. ScopedTx / SystemTx carry no query methods yet; these fakes
 * grow alongside the ports as the write and read paths add real needs.
 */
export function inMemoryMemoryStore(): MemoryStore {
  return {
    withScope: async <T>(scope: Scope, fn: (tx: { scope: Scope }) => Promise<T>) =>
      fn({ scope: { ...scope } }),
  };
}

export function inMemorySystemStore(): SystemStore {
  return {
    withSystemScope: async <T>(
      workspaceId: string,
      fn: (tx: { workspaceId: string }) => Promise<T>,
    ) => fn({ workspaceId }),
  };
}
