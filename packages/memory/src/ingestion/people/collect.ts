import type { Handle, TranscriptInput } from '@eara/core';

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
