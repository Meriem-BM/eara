import type { Scope } from '@eara/core';

export interface Participant {
  id: string;
  name: string;
  email: string | null;
}

export function createParticipants() {
  const people = new Map<string, Participant>();
  const names = new Set<string>();

  const syncNames = () => {
    names.clear();
    for (const { name } of people.values()) names.add(name);
  };

  return {
    add: (participant: Participant): void => {
      people.set(participant.id, participant);
      syncNames();
    },

    remove: (id: string): boolean => {
      const removed = people.delete(id);
      syncNames();
      return removed;
    },

    has: (id: string): boolean => people.has(id),
    list: () => [...people.values()].map(({ name, email }) => ({ name, email })),

    /** The same set all along, kept up to date as people come and go. */
    names: (): ReadonlySet<string> => names,
  };
}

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
  return listenerIds.length < 2
    ? { workspaceId, personId: askerId }
    : { workspaceId, personId: askerId, listenerIds };
}
