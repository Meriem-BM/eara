import { z } from 'zod';
import { nameOf, Participant, textOf, Word } from './schemas.ts';

// Recall's real-time events: the bot's transcript and who is speaking.

/** What the voice session needs from Recall, in its own terms. */
export type RoomEvent =
  | { kind: 'joined' | 'left'; participant: { id: string; name: string; email: string | null } }
  | { kind: 'speech'; participantId: string; speaking: boolean; at: Date }
  | {
      kind: 'line';
      participantId: string;
      speaker: string;
      text: string;
      /** Seconds from the start of the recording: live words carry no clock time. */
      startSeconds: number;
      final: boolean;
    };

const Envelope = z.looseObject({
  event: z.string(),
  data: z.looseObject({ data: z.unknown() }),
});
const Line = z.looseObject({ participant: Participant, words: z.array(Word).min(1) });
const Presence = z.looseObject({
  participant: Participant,
  timestamp: z.looseObject({ absolute: z.iso.datetime({ offset: true }) }),
});

/** The event in the voice session's terms, or null for one it doesn't need. */
export function parseRecallEvent(json: unknown): RoomEvent | null {
  const envelope = Envelope.safeParse(json);
  if (!envelope.success) return null;
  const { event, data } = envelope.data;
  switch (event) {
    case 'transcript.data':
      return line(data.data, true);
    case 'transcript.partial_data':
      return line(data.data, false);
    case 'participant_events.join':
      return presence(data.data, 'joined');
    case 'participant_events.leave':
      return presence(data.data, 'left');
    case 'participant_events.speech_on':
      return speech(data.data, true);
    case 'participant_events.speech_off':
      return speech(data.data, false);
    default:
      return null;
  }
}

function line(data: unknown, final: boolean): RoomEvent | null {
  const parsed = Line.safeParse(data);
  if (!parsed.success) return null;
  const { participant, words } = parsed.data;
  return {
    kind: 'line',
    participantId: String(participant.id),
    speaker: nameOf(participant),
    text: textOf(words),
    startSeconds: words[0]?.start_timestamp.relative ?? 0,
    final,
  };
}

function presence(data: unknown, kind: 'joined' | 'left'): RoomEvent | null {
  const parsed = Presence.safeParse(data);
  if (!parsed.success) return null;
  const { participant } = parsed.data;
  return {
    kind,
    participant: {
      id: String(participant.id),
      name: nameOf(participant),
      email: participant.email ?? null,
    },
  };
}

function speech(data: unknown, speaking: boolean): RoomEvent | null {
  const parsed = Presence.safeParse(data);
  if (!parsed.success) return null;
  const { participant, timestamp } = parsed.data;
  return {
    kind: 'speech',
    participantId: String(participant.id),
    speaking,
    at: new Date(timestamp.absolute),
  };
}

const BotOf = z.looseObject({
  data: z.looseObject({ bot: z.looseObject({ id: z.string().min(1) }) }),
});

/** Which bot an event came from: needed to post in that meeting's chat. */
export function botIdOf(json: unknown): string | null {
  const parsed = BotOf.safeParse(json);
  return parsed.success ? parsed.data.data.bot.id : null;
}

/** What we put on the bot when it joins, and read back when the meeting is done. */
const MeetingMetadata = z.object({
  workspace_id: z.uuid(),
  joiner_id: z.uuid(),
  title: z.string().min(1),
  series_key: z.string().min(1).optional(),
  started_at: z.iso.datetime({ offset: true }),
});
type MeetingMetadata = z.infer<typeof MeetingMetadata>;

const TranscriptDone = z.looseObject({
  event: z.literal('transcript.done'),
  data: z.looseObject({
    bot: z.looseObject({ id: z.string().min(1), metadata: MeetingMetadata }),
  }),
});

/** The bot whose final transcript is ready, with its metadata, or null for any other event. */
export function transcriptReady(json: unknown): { botId: string; meeting: MeetingMetadata } | null {
  const parsed = TranscriptDone.safeParse(json);
  return parsed.success
    ? { botId: parsed.data.data.bot.id, meeting: parsed.data.data.bot.metadata }
    : null;
}
