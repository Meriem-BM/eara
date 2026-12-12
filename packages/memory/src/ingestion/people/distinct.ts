import type { ConversationParticipant } from '@eara/core';
import { nameKey, type Participant } from './collect.ts';

/**
 * One participant per person, each under a name no one else in the batch has.
 * Speakers are told apart by name downstream, so two people called Alex become
 * "Alex" and "Alex (2)". Entries sharing a handle are the same person; entries with
 * no handle are the same person only under the same name.
 */
export function distinctPeople(entries: readonly ConversationParticipant[]) {
  const participants: Participant[] = [];
  const indexOf = (entry: ConversationParticipant): number =>
    participants.findIndex((known) =>
      entry.handles.length === 0
        ? known.handles.length === 0 && nameKey(known.name) === nameKey(entry.name)
        : entry.handles.some((handle) =>
            known.handles.some(
              (other) => other.kind === handle.kind && other.value === handle.value,
            ),
          ),
    );
  const uniqueName = (name: string): string => {
    const taken = new Set(participants.map((known) => nameKey(known.name)));
    let candidate = name.trim();
    for (let n = 2; taken.has(nameKey(candidate)); n += 1) candidate = `${name.trim()} (${n})`;
    return candidate;
  };

  for (const entry of entries) {
    const index = indexOf(entry);
    const known = participants[index];
    if (known === undefined) {
      participants.push({
        name: uniqueName(entry.name),
        handles: [...entry.handles],
        matchByName: false,
      });
      continue;
    }
    for (const handle of entry.handles) {
      const has = known.handles.some((h) => h.kind === handle.kind && h.value === handle.value);
      if (!has) known.handles.push(handle);
    }
  }
  return {
    participants,
    nameOf: (entry: ConversationParticipant): string =>
      participants[indexOf(entry)]?.name ?? entry.name.trim(),
  };
}
