import type { TranscriptInput } from '@eara/core';
import type { RecordedMeeting } from './types/client.ts';
import { nameOf, textOf } from './utils/text.ts';

/** What a finished meeting's transcript doesn't say itself. */
interface MeetingMeta {
  title: string;
  startedAt: Date;
  seriesKey: string | null;
}

/**
 * The meeting as memory takes it. The bot's id is the meeting's, so the same transcript twice
 * changes nothing.
 */
export function toTranscriptInput(
  botId: string,
  meta: MeetingMeta,
  { transcript, participants }: RecordedMeeting,
): TranscriptInput {
  const utterances = transcript.filter((utterance) => utterance.words.length > 0);
  const firstSeconds = utterances[0]?.words[0]?.start_timestamp.relative ?? 0;
  const ms = (seconds: number) => Math.round((seconds - firstSeconds) * 1000);

  return {
    externalId: botId,
    title: meta.title,
    ...(meta.seriesKey === null ? {} : { seriesKey: meta.seriesKey }),
    startedAt: new Date(meta.startedAt.getTime() + firstSeconds * 1000).toISOString(),
    attendees: everyone([...utterances.map(({ participant }) => participant), ...participants]),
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

/** Whoever was there, once each by name. Someone who only listened heard it all too. */
function everyone(present: RecordedMeeting['participants']): TranscriptInput['attendees'] {
  const byName = new Map<string, TranscriptInput['attendees'][number]>();
  for (const participant of present) {
    const name = nameOf(participant);
    if (byName.has(name.toLowerCase())) continue;
    byName.set(name.toLowerCase(), {
      name,
      ...(participant.email ? { email: participant.email } : {}),
    });
  }
  return [...byName.values()];
}
