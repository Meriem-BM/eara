import type { PersonHere, Scope } from '@eara/core';
import type { Participant } from '../types/room.ts';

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
    nameOf: (id: string): string | null => people.get(id)?.name ?? null,
    list: () => [...people.values()].map(({ id, name, email }) => ({ id, name, email })),

    /** The same set all along, kept up to date as people come and go. */
    names: (): ReadonlySet<string> => names,
  };
}

/**
 * The scope Eara reads in for this room: the member who brought it, narrowed to everyone listening.
 * With anyone unknown, memory is off (null) and Eara answers only from this meeting.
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

/** Everyone here by their id in the call, as whoever brought Eara is asked about them. */
export function peopleHere(
  present: readonly Participant[],
  matched: readonly (string | null)[],
  inviterId: string,
): ReadonlyMap<string, PersonHere> {
  return new Map(
    present.map(({ id, name }, at) => {
      const isTwice = matched.filter((personId) => personId === matched[at]).length > 1;
      return [id, { name, isInviter: matched[at] === inviterId, isTwice }];
    }),
  );
}
