import { nameKey, type TranscriptInput } from '@eara/core';

/**
 * The transcript without the teammates who weren't there. Whoever brought Eara said that these names
 * weren't really them, so what was said under one stays, as someone we don't know.
 */
export function withoutTurnedAway(
  transcript: TranscriptInput,
  names: readonly string[],
): TranscriptInput {
  const turnedAway = new Set(names.map(nameKey));
  if (turnedAway.size === 0) return transcript;
  const isOut = (name: string) => turnedAway.has(nameKey(name));
  const unknown = (name: string) => `${name} (not confirmed)`;
  return {
    ...transcript,
    attendees: transcript.attendees.map((person) =>
      isOut(person.name) ? { name: unknown(person.name) } : person,
    ),
    turns: transcript.turns.map((turn) =>
      isOut(turn.speaker) ? { ...turn, speaker: unknown(turn.speaker) } : turn,
    ),
  };
}
