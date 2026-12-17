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
