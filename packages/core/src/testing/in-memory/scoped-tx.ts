import type { Scope } from '../../domain/conversation.ts';
import type { ScopedTx } from '../../ports/memory-store.ts';
import type { InMemoryState } from './state.ts';

/** Mirrors the app_user RLS policies: workspace for people, audience membership for threads. */
export function inMemoryScopedTx(state: InMemoryState, scope: Scope): ScopedTx {
  const canSee = (audienceSetId: string) =>
    state.audienceSets.some(
      (set) =>
        set.id === audienceSetId &&
        set.workspaceId === scope.workspaceId &&
        set.memberIds.includes(scope.personId),
    );

  return {
    scope,
    findPerson: async (personId) =>
      state.people.find((p) => p.id === personId && p.workspaceId === scope.workspaceId) ?? null,
    findVisibleThread: async (threadId) =>
      state.threads.find(
        (t) => t.id === threadId && t.workspaceId === scope.workspaceId && canSee(t.audienceSetId),
      ) ?? null,
  };
}
