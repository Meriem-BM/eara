import type { TranscriptInput } from '@eara/core';
import { z } from 'zod';
import { nameOf } from './events.ts';

/** The final transcript Recall makes after the call: one entry per utterance. */
export const RecallTranscript = z.array(
  z.looseObject({
    participant: z.looseObject({
      id: z.number().int(),
      name: z.string().nullable(),
      email: z.string().nullable().optional(),
    }),
    words: z.array(
      z.looseObject({
        text: z.string(),
        start_timestamp: z.looseObject({ relative: z.number() }),
        end_timestamp: z.looseObject({ relative: z.number() }).nullable(),
      }),
    ),
  }),
);
export type RecallTranscript = z.infer<typeof RecallTranscript>;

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
  const turns = utterances.map(({ participant, words }) => {
    const first = words[0];
    const last = words[words.length - 1];
    const start = first?.start_timestamp.relative ?? firstSeconds;
    return {
      speaker: nameOf(participant),
      startMs: ms(start),
      endMs: ms(last?.end_timestamp?.relative ?? last?.start_timestamp.relative ?? start),
      text: words.map((word) => word.text).join(' '),
    };
  });

  const attendees = new Map<string, { name: string; email?: string }>();
  for (const invitee of meta.invitees) attendees.set(invitee.name.toLowerCase(), invitee);
  for (const { participant } of utterances) {
    const name = nameOf(participant);
    if (!attendees.has(name.toLowerCase())) {
      attendees.set(name.toLowerCase(), {
        name,
        ...(participant.email ? { email: participant.email } : {}),
      });
    }
  }

  return {
    externalId: botId,
    title: meta.title,
    ...(meta.seriesKey === null ? {} : { seriesKey: meta.seriesKey }),
    startedAt: new Date(meta.startedAt.getTime() + firstSeconds * 1000).toISOString(),
    attendees: [...attendees.values()],
    turns,
  };
}
