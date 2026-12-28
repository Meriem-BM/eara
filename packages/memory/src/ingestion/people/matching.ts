import type { Person } from '@eara/core';
import { nameKey } from '@eara/core';
import type { SystemTx } from '@eara/core/system-store';
import type { WriteDeps } from '../../deps.ts';
import { isDefined } from '../../utils/lists.ts';
import type { Batch } from '../batch.ts';
import { handleKey, type Participant } from './participants.ts';

// How sure we are of what a source told us, until the person confirms it.
const HANDLE_CONFIDENCE = 0.8;
const MEETING_NAME_CONFIDENCE = 0.5;

export interface KnownPeople {
  /** The person behind each name key. */
  known: Map<string, Person>;
  /** Name keys of people who share a name with someone we know, but are someone else. */
  namesakes: Set<string>;
}

/**
 * Finds who the participants already are: by email or account first, then by name in meetings.
 * When two people share a name we don't guess, because the wrong one would see the conversation.
 */
export async function findKnownPeople(
  tx: SystemTx,
  participants: readonly Participant[],
): Promise<KnownPeople> {
  const byHandle = await peopleByHandle(tx, participants);
  const byName = await peopleByName(
    tx,
    participants.filter(({ matchByName }) => matchByName).map(({ name }) => name),
  );

  const known = new Map<string, Person>();
  const namesakes = new Set<string>();
  for (const participant of participants) {
    const key = nameKey(participant.name);
    const sameHandle = participant.handles.map((h) => byHandle.get(handleKey(h))).find(isDefined);
    const sameName = participant.matchByName ? byName(key) : undefined;

    if (sameHandle !== undefined) known.set(key, sameHandle);
    else if (sameName === undefined) continue;
    else if (sameName === 'several') namesakes.add(key);
    else if (await hasOtherHandle(tx, sameName, participant)) namesakes.add(key);
    else known.set(key, sameName);
  }
  return { known, namesakes };
}

async function peopleByHandle(
  tx: SystemTx,
  participants: readonly Participant[],
): Promise<Map<string, Person>> {
  const handles = participants.flatMap((participant) => participant.handles);
  const found = new Map<string, Person>();
  for (const kind of new Set(handles.map((handle) => handle.kind))) {
    const values = handles.filter((handle) => handle.kind === kind).map(({ value }) => value);
    for (const { value, person } of await tx.findPeopleByIdentity(kind, values)) {
      found.set(handleKey({ kind, value }), person);
    }
  }
  return found;
}

/**
 * Looks people up by a name they had in an earlier meeting, then by their own name. "Several"
 * when a member was heard under a name that someone else has too.
 */
async function peopleByName(
  tx: SystemTx,
  names: readonly string[],
): Promise<(key: string) => Person | 'several' | undefined> {
  const inMeetings = new Map<string, Person>();
  for (const { value, person } of await tx.findPeopleByIdentity('meeting_name', names.map(nameKey)))
    inMeetings.set(value, person);

  const named = new Map<string, Map<string, Person>>();
  for (const { value, person } of await tx.findPeopleByDisplayName(names)) {
    const key = nameKey(value);
    const sharing = named.get(key) ?? new Map<string, Person>();
    named.set(key, sharing.set(person.id, person));
  }

  return (key) => {
    const heard = inMeetings.get(key);
    const others = [...(named.get(key)?.values() ?? [])].filter(({ id }) => id !== heard?.id);
    if (heard === undefined) return others.length === 1 ? others[0] : undefined;
    // A contact can't sign in, so nobody sees more when it is the wrong one.
    return heard.userId === null || others.length === 0 ? heard : 'several';
  };
}

/**
 * True when a participant came with an address we don't know, and the person with that name has
 * another one. They may be a guest with the same name, so we don't show the person the meeting.
 */
async function hasOtherHandle(
  tx: SystemTx,
  person: Person,
  { handles }: Participant,
): Promise<boolean> {
  if (handles.length === 0) return false;
  for (const id of await tx.listIdsOf(person.id)) {
    for (const { kind } of handles) {
      if ((await tx.findHandles(id, kind)).length > 0) return true;
    }
  }
  return false;
}

/** Gives every participant a person id, adding a contact for those we don't know. By name key. */
export async function resolveParticipants(
  tx: SystemTx,
  deps: Pick<WriteDeps, 'ids' | 'clock'>,
  participants: readonly Participant[],
): Promise<Map<string, string>> {
  const { known, namesakes } = await findKnownPeople(tx, participants);
  const resolved = new Map<string, string>();
  const addedByHandle = new Map<string, string>();

  for (const participant of participants) {
    const key = nameKey(participant.name);
    const person = known.get(key);
    const knownId = participant.personId ?? person?.id;
    // One person can be listed under two names with the same email.
    const addedId = participant.handles
      .map((handle) => addedByHandle.get(handleKey(handle)))
      .find(isDefined);

    const personId =
      knownId ?? addedId ?? (await addContact(tx, deps, participant, namesakes.has(key)));
    resolved.set(key, personId);
    if (knownId === undefined && addedId === undefined)
      for (const handle of participant.handles) addedByHandle.set(handleKey(handle), personId);
  }
  return resolved;
}

async function addContact(
  tx: SystemTx,
  deps: Pick<WriteDeps, 'ids' | 'clock'>,
  { name, handles, matchByName }: Participant,
  isNamesake: boolean,
): Promise<string> {
  const contact = await tx.createContact({
    id: deps.ids.uuid(),
    displayName: name,
    identities: [
      ...handles.map((handle) => ({ ...handle, confidence: HANDLE_CONFIDENCE })),
      // The name alone can't point to a namesake, because it is someone else's name too.
      ...(matchByName && !isNamesake
        ? [
            {
              kind: 'meeting_name' as const,
              value: nameKey(name),
              confidence: MEETING_NAME_CONFIDENCE,
            },
          ]
        : []),
    ],
    createdAt: deps.clock.now(),
  });
  return contact.id;
}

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
