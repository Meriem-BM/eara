import { Envelope, Line, Presence } from './schemas/events.ts';
import { nameOf, textOf } from './utils/text.ts';

// Recall's real-time events: the bot's transcript and who is speaking.

/** What the voice session needs from Recall, in its own terms. */
type RoomEvent =
  | {
      kind: 'joined' | 'left';
      participant: { id: string; name: string; email: string | null };
      at: Date;
      recordingStartedAt: Date;
    }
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
  const { participant, timestamp } = parsed.data;
  const at = new Date(timestamp.absolute);
  return {
    kind,
    participant: {
      id: String(participant.id),
      name: nameOf(participant),
      email: participant.email ?? null,
    },
    at,
    recordingStartedAt: new Date(at.getTime() - timestamp.relative * 1_000),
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
