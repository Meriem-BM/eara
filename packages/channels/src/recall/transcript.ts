import type { TranscriptInput } from '@eara/core';
import { nameOf, type RecallTranscript, textOf } from './schemas.ts';

/** What a finished meeting's transcript doesn't say itself. */
export interface MeetingMeta {
  title: string;
  startedAt: Date;
  seriesKey: string | null;
  /** From the calendar invite, when there is one: emails match people best. */
  invitees: { name: string; email?: string }[];
}

/**
 * The meeting as memory ingests it. The bot id is the meeting's external id, so a
 * second delivery of the same transcript changes nothing. Turns are timed from the
 * first word.
 */
export function toTranscriptInput(
  botId: string,
  meta: MeetingMeta,
  transcript: RecallTranscript,
): TranscriptInput {
  const utterances = transcript.filter((utterance) => utterance.words.length > 0);
  const firstSeconds = utterances[0]?.words[0]?.start_timestamp.relative ?? 0;
  const ms = (seconds: number) => Math.round((seconds - firstSeconds) * 1000);

  return {
    externalId: botId,
    title: meta.title,
    ...(meta.seriesKey === null ? {} : { seriesKey: meta.seriesKey }),
    startedAt: new Date(meta.startedAt.getTime() + firstSeconds * 1000).toISOString(),
    attendees: attendeesOf(meta.invitees, utterances),
    turns: utterances.map(({ participant, words }) => {
      const last = words.at(-1);
      const start = words[0]?.start_timestamp.relative ?? firstSeconds;
      return {
        speaker: nameOf(participant),
        startMs: ms(start),
        endMs: ms(last?.end_timestamp?.relative ?? last?.start_timestamp.relative ?? start),
        text: textOf(words),
      };
    }),
  };
}

/** Everyone invited, then whoever else spoke, once each by name. */
function attendeesOf(
  invitees: MeetingMeta['invitees'],
  utterances: RecallTranscript,
): MeetingMeta['invitees'] {
  const byName = new Map(invitees.map((invitee) => [invitee.name.toLowerCase(), invitee]));
  for (const { participant } of utterances) {
    const name = nameOf(participant);
    if (byName.has(name.toLowerCase())) continue;
    byName.set(name.toLowerCase(), {
      name,
      ...(participant.email ? { email: participant.email } : {}),
    });
  }
  return [...byName.values()];
}
