import type { BriefingFacts, CalendarDay, RecordView } from '@eara/core';
import { testUuid } from '@support/mocks/runtime.ts';
import { composeBriefing } from '@worker/briefing/compose.ts';
import { describe, expect, it } from 'vitest';

let next = 1;
const record = (content: string, dueDate?: string): RecordView => ({
  id: testUuid(next++),
  kind: dueDate === undefined ? 'decision' : 'commitment',
  content,
  attrs: dueDate === undefined ? {} : { dueDate },
  assertedBy: null,
  heldBy: null,
  commitmentState: dueDate === undefined ? null : 'open',
  chainId: testUuid(next++),
  validFrom: new Date('2026-12-01T10:00:00Z'),
  recordedAt: new Date('2026-12-01T10:00:00Z'),
  confidence: 0.9,
  current: true,
});
const nothing: BriefingFacts = { promises: [], changes: [], conflicts: [] };
const free: CalendarDay = {
  status: 'connected',
  date: '2026-12-17',
  timezone: 'Europe/Paris',
  meetings: [],
};
const brief = (facts: BriefingFacts, calendar: CalendarDay | 'failed') =>
  composeBriefing({
    person: 'Sara Lindqvist',
    assistant: { name: 'Nova', emailAddress: 'nova@fernway-mail.test' },
    localDate: '2026-12-17',
    calendar,
    facts,
  });

describe('composeBriefing', () => {
  it('lays out the day in the local time zone, late promises apart from those due soon', () => {
    const text = brief(
      {
        promises: [
          record('Lina will share the new designs.', '2026-12-18'),
          record('Omar will send the contract.', '2026-12-16'),
          record('Sara will book the venue.', '2026-12-17'),
        ],
        changes: [
          {
            before: record('We launch on December 15.'),
            after: record('We launch on January 20.'),
          },
        ],
        conflicts: [{ a: record('The budget is 35k.'), b: record('The budget is 40k.') }],
      },
      {
        ...free,
        meetings: [
          {
            start: '2026-12-17T09:00:00.000Z',
            end: '2026-12-17T09:30:00.000Z',
            allDay: false,
            title: 'Fernway weekly',
            attendees: ['Sara Lindqvist', 'Omar Said', 'Lina Haddad', 'nova@fernway-mail.test'],
            assistantJoining: true,
          },
          {
            start: '2026-12-16T23:00:00.000Z',
            end: '2026-12-17T23:00:00.000Z',
            allDay: true,
            title: 'Offsite',
            attendees: [],
            assistantJoining: false,
          },
        ],
      },
    );

    expect(text).toBe(
      [
        "Hi Sara, here's Thursday, December 17.",
        '',
        'Today',
        '• All day: Offsite',
        "• 10:00 Fernway weekly, with Omar Said and Lina Haddad (I'll be there)",
        '',
        'Late',
        '• Omar will send the contract (due December 16)',
        '',
        'Due soon',
        '• Sara will book the venue (due today)',
        '• Lina will share the new designs (due tomorrow)',
        '',
        'Changed since yesterday',
        '• We launch on January 20 (before: We launch on December 15)',
        '',
        'Not settled',
        '• “The budget is 35k” or “The budget is 40k”?',
      ].join('\n'),
    );
  });

  it('says nothing needs attention only when everything could be read', () => {
    expect(brief(nothing, free)).toContain('Nothing needs your attention today.');
    expect(brief(nothing, { status: 'not_connected' })).toContain('Nothing needs your attention');
    for (const calendar of ['failed', { status: 'revoked' }] as const) {
      const text = brief(nothing, calendar);
      expect(text).toContain('calendar');
      expect(text).not.toContain('Nothing needs');
    }
  });

  it('stops a long section at five and says how many are left', () => {
    const promises = Array.from({ length: 8 }, (_, i) => record(`Promise ${i}.`, '2026-12-10'));
    const text = brief({ ...nothing, promises }, free);
    expect(text.match(/^• Promise/gm)).toHaveLength(5);
    expect(text).toContain('• and 3 more');
  });
});
