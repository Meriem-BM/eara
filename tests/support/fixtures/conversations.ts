import type { ExtractedRecord, TranscriptInput } from '@eara/core';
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
