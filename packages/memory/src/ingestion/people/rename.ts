import type { Person } from '@eara/core';
import type { Batch } from '../batch.ts';
import { nameKey, type Participant } from './collect.ts';

/**
 * Speakers known under another name ("Meriem" in the meeting tool, "Sara Lindqvist"
 * in Eara) are named after the person before extraction, so records say who they
 * are. A name already taken by someone else in the batch is left alone: two people
 * must not end up under one name.
 */
export function nameKnownSpeakers(batch: Batch, known: ReadonlyMap<string, Person>): Batch {
  const renamed = new Map<string, Participant>();
  for (const participant of batch.participants) {
    const key = nameKey(participant.name);
    const person = known.get(key);
    // A merged person's own name is not theirs any more.
    if (person === undefined || person.mergedInto !== null) continue;
    const target = nameKey(person.displayName);
    if (target === key) continue;
    const holder = batch.participants.find((other) => nameKey(other.name) === target);
    if (holder !== undefined && known.get(target)?.id !== person.id) continue;
    renamed.set(key, { ...participant, name: person.displayName, personId: person.id });
  }
  if (renamed.size === 0) return batch;

  const nameOf = (name: string) => renamed.get(nameKey(name))?.name ?? name;
  const participants = new Map<string, Participant>();
  for (const participant of batch.participants) {
    const next = renamed.get(nameKey(participant.name)) ?? participant;
    const key = nameKey(next.name);
    const earlier = participants.get(key);
    participants.set(
      key,
      earlier === undefined
        ? next
        : {
            ...earlier,
            handles: [...earlier.handles, ...next.handles],
            ...personOf(earlier, next),
          },
    );
  }
  return {
    ...batch,
    turns: batch.turns.map((turn) => ({ ...turn, speaker: nameOf(turn.speaker) })),
    participants: [...participants.values()],
    audience:
      batch.audience === 'everyone'
        ? 'everyone'
        : [...new Set(batch.audience.map((key) => nameKey(nameOf(key))))],
  };
}

const personOf = (a: Participant, b: Participant) => {
  const personId = a.personId ?? b.personId;
  return personId === undefined ? {} : { personId };
};
