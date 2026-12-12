import { z } from 'zod';

// Recall's real-time events (API v1, December 2026): the bot's transcript and who is
// speaking. Only the fields used are read; anything else in a payload is ignored.

const Participant = z.looseObject({
  id: z.number().int(),
  name: z.string().nullable(),
  email: z.string().nullable().optional(),
});

const Word = z.looseObject({
  text: z.string(),
  start_timestamp: z.looseObject({ relative: z.number() }),
  end_timestamp: z.looseObject({ relative: z.number() }).nullable(),
});

const Envelope = z.looseObject({
  event: z.string(),
  data: z.looseObject({ data: z.unknown() }),
});

const LineData = z.looseObject({ participant: Participant, words: z.array(Word).min(1) });
const ParticipantData = z.looseObject({
  participant: Participant,
  timestamp: z.looseObject({ absolute: z.iso.datetime({ offset: true }) }),
});

export type RecallParticipant = z.infer<typeof Participant>;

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

/** A name for a participant the platform didn't name (a dial-in, say). */
export const nameOf = (participant: RecallParticipant): string =>
  participant.name?.trim() || `Participant ${participant.id}`;

export function parseRecallEvent(json: unknown): RoomEvent | null {
  const envelope = Envelope.safeParse(json);
  if (!envelope.success) return null;
  const { event, data } = envelope.data;

  if (event === 'transcript.data' || event === 'transcript.partial_data') {
    const line = LineData.safeParse(data.data);
    if (!line.success) return null;
    const [first] = line.data.words;
    return {
      kind: 'line',
      participantId: String(line.data.participant.id),
      speaker: nameOf(line.data.participant),
      text: line.data.words.map((word) => word.text).join(' '),
      startSeconds: first?.start_timestamp.relative ?? 0,
      final: event === 'transcript.data',
    };
  }

  const kind = PARTICIPANT_EVENTS[event];
  if (kind === undefined) return null;
  const parsed = ParticipantData.safeParse(data.data);
  if (!parsed.success) return null;
  const { participant, timestamp } = parsed.data;
  if (kind === 'speech_on' || kind === 'speech_off') {
    return {
      kind: 'speech',
      participantId: String(participant.id),
      speaking: kind === 'speech_on',
      at: new Date(timestamp.absolute),
    };
  }
  return {
    kind,
    participant: {
      id: String(participant.id),
      name: nameOf(participant),
      email: participant.email ?? null,
    },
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

const PARTICIPANT_EVENTS: Partial<Record<string, 'joined' | 'left' | 'speech_on' | 'speech_off'>> =
  {
    'participant_events.join': 'joined',
    'participant_events.leave': 'left',
    'participant_events.speech_on': 'speech_on',
    'participant_events.speech_off': 'speech_off',
  };
