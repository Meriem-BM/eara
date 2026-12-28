import {
  type ConversationParticipant,
  type Handle,
  nameKey,
  type TranscriptInput,
} from '@eara/core';

/** Someone who took part in a conversation, as the source names them. */
export interface Participant {
  name: string;
  /** Their email or account ids, with emails in lower case. */
  handles: Handle[];
  /**
   * True for meetings, where the meeting tool gives the names. In chats and emails anyone can
   * type any name, so only a handle says who they are.
   */
  matchByName: boolean;
  /** Set when we already know them and gave them the name we know them by. */
  personId?: string;
}

export const handleKey = ({ kind, value }: Handle): string => `${kind}:${value}`;

/**
 * Lists everyone in a meeting once: who was invited, and who spoke without being listed. Two
 * people invited as "Alex" with different emails are "Alex (1)" and "Alex (2)". The transcript
 * can't say which of them spoke, so that "Alex" is someone we don't know.
 */
export function collectParticipants(transcript: TranscriptInput): Participant[] {
  const invited = new Map<string, Participant[]>();
  for (const { name, email } of transcript.attendees) {
    const key = nameKey(name);
    const called = invited.get(key) ?? [];
    invited.set(key, called);

    const handles: Handle[] =
      email === undefined ? [] : [{ kind: 'email', value: email.trim().toLowerCase() }];
    const same = called.find((known) => maySharePerson(known.handles, handles));
    if (same === undefined) called.push({ name: name.trim(), handles, matchByName: true });
    else if (same.handles.length === 0) same.handles = handles;
  }

  const spoke = new Map<string, Participant>();
  for (const { speaker } of transcript.turns) {
    const key = nameKey(speaker);
    const called = invited.get(key) ?? [];
    if (called.length === 1 || spoke.has(key)) continue;
    spoke.set(key, { name: speaker.trim(), handles: [], matchByName: called.length === 0 });
  }

  return [...[...invited.values()].flatMap(numbered), ...spoke.values()];
}

/** Nothing says they are two people: one has no email, or both have the same. */
const maySharePerson = ([a]: readonly Handle[], [b]: readonly Handle[]): boolean =>
  a === undefined || b === undefined || a.value === b.value;

const numbered = (called: readonly Participant[]): readonly Participant[] =>
  called.length === 1
    ? called
    : called.map((person, index) => ({
        ...person,
        name: `${person.name} (${index + 1})`,
        matchByName: false,
      }));

/**
 * Lists everyone in a chat or email once, each under their own name. Two people called Alex
 * become "Alex" and "Alex (2)". People who share a handle are the same person. Without a
 * handle, they are the same person only when the name is the same.
 */
export function distinctPeople(entries: readonly ConversationParticipant[]) {
  const participants: Participant[] = [];
  const find = (entry: ConversationParticipant) =>
    participants.find((known) => isSamePerson(known, entry));

  for (const entry of entries) {
    const known = find(entry);
    if (known === undefined) {
      participants.push({
        name: freeName(entry.name.trim(), participants),
        handles: [...entry.handles],
        matchByName: false,
      });
      continue;
    }
    const has = new Set(known.handles.map(handleKey));
    known.handles.push(...entry.handles.filter((handle) => !has.has(handleKey(handle))));
  }

  return {
    participants,
    nameOf: (entry: ConversationParticipant): string => find(entry)?.name ?? entry.name.trim(),
  };
}

function isSamePerson(known: Participant, entry: ConversationParticipant): boolean {
  if (entry.handles.length === 0)
    return known.handles.length === 0 && nameKey(known.name) === nameKey(entry.name);
  const keys = new Set(known.handles.map(handleKey));
  return entry.handles.some((handle) => keys.has(handleKey(handle)));
}

/** The name itself, or with a number when someone else has it. */
function freeName(name: string, participants: readonly Participant[]): string {
  const taken = new Set(participants.map((known) => nameKey(known.name)));
  let free = name;
  for (let n = 2; taken.has(nameKey(free)); n += 1) free = `${name} (${n})`;
  return free;
}
