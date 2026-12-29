import type { Person } from '@eara/core';
import { nameKey } from '@eara/core';
import type { Batch } from '../types/batch.ts';
import type { Participant } from '../types/people.ts';

/**
 * Gives speakers the name we know them by, so records say who they are. In the meeting tool
 * they may be "Sara L.", for example.
 */
export function nameKnownSpeakers(batch: Batch, known: ReadonlyMap<string, Person>): Batch {
  const renamed = renamedPeople(batch.participants, known);
  if (renamed.size === 0) return batch;

  const nameOf = (name: string) => renamed.get(nameKey(name))?.name ?? name;
  return {
    ...batch,
    turns: batch.turns.map((turn) => ({ ...turn, speaker: nameOf(turn.speaker) })),
    participants: joinByName(
      batch.participants.map(
        (participant) => renamed.get(nameKey(participant.name)) ?? participant,
      ),
    ),
    audience:
      batch.audience === 'everyone'
        ? 'everyone'
        : [...new Set(batch.audience.map((key) => nameKey(nameOf(key))))],
  };
}

/** The participants we know under another name, with that name. By their old name key. */
function renamedPeople(
  participants: readonly Participant[],
  known: ReadonlyMap<string, Person>,
): Map<string, Participant> {
  const names = new Set(participants.map(({ name }) => nameKey(name)));
  const renamed = new Map<string, Participant>();
  /** Who has each name we gave. */
  const given = new Map<string, string>();
  for (const participant of participants) {
    const key = nameKey(participant.name);
    const person = known.get(key);
    if (person === undefined) continue;

    const target = nameKey(person.displayName);
    // Two people must not end up under one name.
    const taken =
      (names.has(target) && known.get(target)?.id !== person.id) ||
      (given.get(target) ?? person.id) !== person.id;
    if (target === key || taken) continue;
    given.set(target, person.id);
    renamed.set(key, { ...participant, name: person.displayName, personId: person.id });
  }
  return renamed;
}

/** Joins the entries that now have the same name, because they are the same person. */
function joinByName(participants: readonly Participant[]): Participant[] {
  const joined = new Map<string, Participant>();
  for (const participant of participants) {
    const key = nameKey(participant.name);
    const earlier = joined.get(key);
    const personId = earlier?.personId ?? participant.personId;
    joined.set(key, {
      ...(earlier ?? participant),
      handles: [...(earlier?.handles ?? []), ...participant.handles],
      ...(personId === undefined ? {} : { personId }),
    });
  }
  return [...joined.values()];
}
