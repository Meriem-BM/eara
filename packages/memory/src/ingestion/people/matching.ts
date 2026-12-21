import type { Handle, IdentityKind, Person } from '@eara/core';
import { nameKey } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { WriteDeps } from '../../deps.ts';
import { isDefined } from '../../utils/lists.ts';
import type { Batch } from '../batch.ts';
import type { Participant } from './participants.ts';

// Confidence of identities learned from a source, not confirmed by the person.
const HANDLE_CONFIDENCE = 0.8;
const MEETING_NAME_CONFIDENCE = 0.5;

const canonicalId = (person: Person): string => person.mergedInto ?? person.id;
const handleKey = (handle: Handle): string => `${handle.kind}:${handle.value}`;

/**
 * Who each participant already is: a handle first (email, Telegram id), then, for
 * meetings only, a name this person was seen under before, then the exact display
 * name. A display name shared by two people is NOT guessed: mapping a speaker to the
 * wrong person would show them the wrong conversations. Reads only. Returns
 * participant name key → person (as found: it may have been merged into another).
 */
export async function findKnownPeople(
  tx: SystemTx,
  participants: readonly Participant[],
): Promise<Map<string, Person>> {
  const byHandle = new Map<string, Person>();
  const handlesByKind = new Map<IdentityKind, string[]>();
  for (const handle of participants.flatMap((participant) => participant.handles)) {
    handlesByKind.set(handle.kind, [...(handlesByKind.get(handle.kind) ?? []), handle.value]);
  }
  for (const [kind, values] of handlesByKind) {
    for (const match of await tx.findPeopleByIdentity(kind, values)) {
      byHandle.set(handleKey({ kind, value: match.value }), match.person);
    }
  }

  const named = participants.filter((participant) => participant.matchByName);
  const byMeetingName = new Map(
    (
      await tx.findPeopleByIdentity(
        'meeting_name',
        named.map((participant) => nameKey(participant.name)),
      )
    ).map((match) => [match.value, match.person]),
  );
  const byDisplayName = new Map<string, Map<string, Person>>();
  for (const match of await tx.findPeopleByDisplayName(named.map((p) => p.name))) {
    const key = nameKey(match.value);
    const found = byDisplayName.get(key) ?? new Map<string, Person>();
    byDisplayName.set(key, found.set(canonicalId(match.person), match.person));
  }

  const known = new Map<string, Person>();
  for (const participant of participants) {
    const key = nameKey(participant.name);
    const byName = byDisplayName.get(key);
    const person =
      participant.handles.map((handle) => byHandle.get(handleKey(handle))).find(isDefined) ??
      (participant.matchByName
        ? (byMeetingName.get(key) ?? (byName?.size === 1 ? [...byName.values()][0] : undefined))
        : undefined);
    if (person !== undefined) known.set(key, person);
  }
  return known;
}

/**
 * Every participant as a person id: the one found before extraction, else the one
 * known now, else a new contact. Returns participant name key → person id.
 */
export async function resolveParticipants(
  tx: SystemTx,
  deps: Pick<WriteDeps, 'ids' | 'clock'>,
  participants: readonly Participant[],
): Promise<Map<string, string>> {
  const byHandle = new Map<string, string>();
  const known = await findKnownPeople(tx, participants);
  const resolved = new Map<string, string>();
  for (const participant of participants) {
    const key = nameKey(participant.name);
    const found = known.get(key);
    const personId = participant.personId ?? (found === undefined ? undefined : canonicalId(found));
    if (personId !== undefined) {
      resolved.set(key, personId);
      continue;
    }
    const sameHandle = participant.handles.map((h) => byHandle.get(handleKey(h))).find(isDefined);
    if (sameHandle !== undefined) {
      resolved.set(key, sameHandle);
      continue;
    }
    const contact = await tx.createContact({
      id: deps.ids.uuid(),
      displayName: participant.name,
      identities: [
        ...participant.handles.map((handle) => ({ ...handle, confidence: HANDLE_CONFIDENCE })),
        ...(participant.matchByName
          ? [{ kind: 'meeting_name' as const, value: key, confidence: MEETING_NAME_CONFIDENCE }]
          : []),
      ],
      createdAt: deps.clock.now(),
    });
    // Two participant names with one handle: the second reuses this contact.
    for (const handle of participant.handles) byHandle.set(handleKey(handle), contact.id);
    resolved.set(key, contact.id);
  }
  return resolved;
}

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
