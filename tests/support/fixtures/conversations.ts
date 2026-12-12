import type {
  ConversationInput,
  ConversationParticipant,
  ExtractedRecord,
  TranscriptInput,
} from '@eara/core';
import { LINA, SARA } from './people.ts';

// Conversations and the records a fake extractor "finds" in them.

/** A meeting where each line is a 10-second turn. */
export function meeting(
  externalId: string,
  attendees: TranscriptInput['attendees'],
  lines: Array<[speaker: string, text: string]>,
  startedAt = '2026-11-12T13:00:00Z',
): TranscriptInput {
  return {
    externalId,
    title: 'Fernway weekly',
    seriesKey: 'fernway-weekly',
    startedAt,
    attendees,
    turns: lines.map(([speaker, text], index) => ({
      speaker,
      startMs: index * 10_000,
      endMs: (index + 1) * 10_000,
      text,
    })),
  };
}

export const said = (
  overrides: Partial<ExtractedRecord> & Pick<ExtractedRecord, 'quote' | 'speaker'>,
): ExtractedRecord => ({
  kind: 'decision',
  content: overrides.quote,
  heldBy: 'group',
  entities: [{ name: 'Launch', kind: 'project' }],
  confidence: 0.9,
  ...overrides,
});

/** The default meeting (2026-11-12): Sara decides the launch date; Jonas, uninvited, chimes in. */
export const launchMeeting = meeting(
  'weekly-11-12',
  [SARA, LINA],
  [
    ['Sara Lindqvist', 'We launch on December 1.'],
    ['Lina Haddad', 'Agreed.'],
    ['Jonas', 'Fernway is happy with that.'],
  ],
);
export const launchDecision = said({
  quote: 'We launch on December 1.',
  speaker: 'Sara Lindqvist',
});

/** A meeting a week after the default one (2026-11-19). */
export const meetingAWeekLater = (
  externalId: string,
  attendees: TranscriptInput['attendees'],
  lines: Array<[speaker: string, text: string]>,
) => meeting(externalId, attendees, lines, '2026-11-19T13:00:00Z');

type Person = { name: string; telegram?: string; email?: string };

/** A participant as a channel adapter gives it, with whichever handles are known. */
export const participant = (person: Person): ConversationParticipant => ({
  name: person.name,
  handles: [
    ...(person.email === undefined
      ? []
      : [{ kind: 'email' as const, value: person.email.toLowerCase() }]),
    ...(person.telegram === undefined
      ? []
      : [{ kind: 'telegram' as const, value: person.telegram }]),
  ],
});

/** A Telegram chat: each line is [sender, text, minutes after 09:00 on Dec 1]. */
export function chat(
  externalId: string,
  audience: Person[],
  lines: Array<[sender: Person, text: string, minute: number]>,
  firstMessage = 1,
): ConversationInput {
  return {
    channel: 'telegram',
    externalId,
    title: 'Notes to Eara',
    audience: audience.map(participant),
    messages: lines.map(([sender, text, minute], index) => ({
      externalId: `${externalId}:${firstMessage + index}`,
      sender: participant(sender),
      at: new Date(Date.UTC(2026, 11, 1, 9, minute)).toISOString(),
      text,
    })),
  };
}
