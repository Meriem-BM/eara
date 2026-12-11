import type { TranscriptInput } from '@eara/core';

/** Someone who took part in a meeting, as the transcript names them. */
export interface Participant {
  name: string;
  /** Normalised (trimmed, lowercased), when the attendee list gave one. */
  email: string | null;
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
    byName.set(key, {
      name: existing?.name ?? attendee.name.trim(),
      email:
        existing?.email ?? (attendee.email === undefined ? null : normaliseEmail(attendee.email)),
    });
  }
  for (const turn of transcript.turns) {
    const key = nameKey(turn.speaker);
    if (!byName.has(key)) byName.set(key, { name: turn.speaker.trim(), email: null });
  }
  return [...byName.values()];
}
