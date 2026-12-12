import type { Scope } from '@eara/core';

/**
 * The scope Eara reads in for this room: the member who brought it, narrowed to
 * everyone listening. Anyone unknown could be anyone, so memory is off (null) and
 * Eara answers only from what was said in this meeting.
 */
export function roomScope(
  workspaceId: string,
  askerId: string,
  matched: readonly (string | null)[],
): Scope | null {
  if (matched.some((personId) => personId === null)) return null;
  const listenerIds = [
    ...new Set([askerId, ...matched.flatMap((id) => (id === null ? [] : [id]))]),
  ].toSorted();
  // Alone in the room: the member's own scope.
  return listenerIds.length < 2
    ? { workspaceId, personId: askerId }
    : { workspaceId, personId: askerId, listenerIds };
}
