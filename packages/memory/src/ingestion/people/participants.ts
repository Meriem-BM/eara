import type { ConversationParticipant, Handle, TranscriptInput } from '@eara/core';

/** Someone who took part in a conversation, as the source names them. */
export interface Participant {
  name: string;
  /** Normalised handles (lowercased email, Telegram user id). */
  handles: Handle[];
  /**
   * A meeting's names come from the meeting tool, so a name seen before is a match.
   * In chats and email anyone can type any name, so only a handle identifies them.
   */
  matchByName: boolean;
  /** The person they were found to be before extraction, when named after them. */
  personId?: string;
}

const normaliseEmail = (email: string): string => email.trim().toLowerCase();

/** Case- and whitespace-insensitive key for matching names ("Sara  Lindqvist" = "sara lindqvist"). */
export const nameKey = (name: string): string => name.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Attendees plus anyone who spoke without being listed: they were in the room,
 * so they belong in the meeting's audience. One entry per name.
 */
export function collectParticipants(transcript: TranscriptInput): Participant[] {
  const byName = new Map<string, Participant>();
  for (const attendee of transcript.attendees) {
    const key = nameKey(attendee.name);
    const existing = byName.get(key);
    const email = attendee.email === undefined ? null : normaliseEmail(attendee.email);
    byName.set(key, {
      name: existing?.name ?? attendee.name.trim(),
      handles:
        existing !== undefined && existing.handles.length > 0
          ? existing.handles
          : email === null
            ? []
            : [{ kind: 'email', value: email }],
      matchByName: true,
    });
  }
  for (const turn of transcript.turns) {
    const key = nameKey(turn.speaker);
    if (!byName.has(key)) {
      byName.set(key, { name: turn.speaker.trim(), handles: [], matchByName: true });
    }
  }
  return [...byName.values()];
}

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
