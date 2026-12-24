import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { meetingLink } from '@channels/calendar/meeting-link.ts';
import { mergeInvitation } from '@channels/calendar/merge.ts';
import { occurrencesBetween } from '@channels/calendar/occurrences.ts';
import { readInvitation } from '@channels/calendar/read.ts';
import { describe, expect, it } from 'vitest';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', `${name}.ics`), 'utf8');
const MARCH = new Date('2026-03-01T00:00:00Z');
const MAY = new Date('2026-05-01T00:00:00Z');
const starts = (ics: string, from = MARCH, to = MAY) =>
  occurrencesBetween(ics, from, to).map((occurrence) => occurrence.start.toISOString());

/** The weekly meeting with each update applied in turn, as the mailbox stores it. */
function merged(...names: string[]): ReturnType<typeof mergeInvitation> {
  let stored: string | null = null;
  let last: ReturnType<typeof mergeInvitation> | null = null;
  for (const name of names) {
    last = mergeInvitation(stored, fixture(name));
    stored = last.ics;
  }
  if (last === null) throw new Error('no fixture');
  return last;
}

/** A one-off meeting, as short as an invitation gets. */
const invitation = (...lines: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'METHOD:REQUEST',
    ...lines,
    'BEGIN:VEVENT',
    'UID:one-off',
    'DTSTART;TZID=Europe/Paris:20260401T100000',
    'LOCATION:https://meet.google.com/abc-defg-hij',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

describe('invitations', () => {
  it("never takes a time zone from someone else's invitation", () => {
    const wrongParis = [
      'BEGIN:VTIMEZONE',
      'TZID:Europe/Paris',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:-1100',
      'TZOFFSETTO:-1100',
      'END:STANDARD',
      'END:VTIMEZONE',
    ];
    // Described in the file: its own meaning, for its own meeting only.
    expect(starts(invitation(...wrongParis))).toEqual(['2026-04-01T21:00:00.000Z']);
    expect(starts(invitation())).toEqual(['2026-04-01T08:00:00.000Z']);
  });

  it('gives a meeting without a title one, so its bot and transcript are accepted', () => {
    const [meeting] = occurrencesBetween(invitation(), MARCH, MAY);
    expect(meeting?.title).toBe('Untitled meeting');
  });

  it('reads who, what and where from an invitation', () => {
    expect(readInvitation(fixture('google-weekly'))).toEqual({
      uid: 'weekly-1@google.com',
      method: 'REQUEST',
      title: 'Weekly sync',
      link: 'https://meet.google.com/abc-defg-hij',
      organizer: 'ada@acme.test',
    });
    expect(readInvitation('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n')).toBeNull();
  });

  it('expands a weekly meeting in its own time zone across a DST change', () => {
    const { ics } = merged('google-weekly');
    expect(starts(ics)).toEqual([
      '2026-03-19T09:00:00.000Z',
      '2026-03-26T09:00:00.000Z',
      '2026-04-02T08:00:00.000Z',
      '2026-04-09T08:00:00.000Z',
      '2026-04-16T08:00:00.000Z',
      '2026-04-23T08:00:00.000Z',
    ]);
    const [first] = occurrencesBetween(ics, MARCH, MAY);
    expect(first).toMatchObject({
      end: new Date('2026-03-19T09:30:00Z'),
      link: 'https://meet.google.com/abc-defg-hij',
      title: 'Weekly sync',
    });
  });

  it('a moved occurrence appears at its new time only', () => {
    const { ics, changed } = merged('google-weekly', 'google-weekly-moved');
    expect(changed).toBe(true);
    const march = starts(ics, MARCH, new Date('2026-03-31T00:00:00Z'));
    expect(march).toEqual(['2026-03-19T09:00:00.000Z', '2026-03-26T13:00:00.000Z']);
  });

  it('a cancelled occurrence is skipped', () => {
    const { ics, active } = merged('google-weekly', 'google-weekly-cancel-one');
    expect(active).toBe(true);
    expect(starts(ics)).not.toContain('2026-04-02T08:00:00.000Z');
    expect(starts(ics)).toHaveLength(5);
  });

  it('a cancelled series has no occurrences and is inactive', () => {
    const { ics, active } = merged('google-weekly', 'google-weekly-cancel-all');
    expect(active).toBe(false);
    expect(starts(ics)).toEqual([]);
  });

  it('an older update changes nothing', () => {
    const { ics, changed } = merged('google-weekly-seq2', 'google-weekly-seq1');
    expect(changed).toBe(false);
    expect(starts(ics)[0]).toBe('2026-03-19T10:00:00.000Z');
  });

  it('a zone the file only names is still read in that zone', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:named-zone@acme.test',
      'DTSTART;TZID=America/New_York:20260115T100000',
      'DTEND;TZID=America/New_York:20260115T110000',
      'RRULE:FREQ=DAILY;COUNT=2',
      'LOCATION:https://meet.google.com/abc-defg-hij',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');
    expect(starts(ics, new Date('2026-01-01T00:00:00Z'), new Date('2026-02-01T00:00:00Z'))).toEqual(
      ['2026-01-15T15:00:00.000Z', '2026-01-16T15:00:00.000Z'],
    );
  });

  it('finds the Teams, Zoom and Meet links, and none in a room booking', () => {
    expect(readInvitation(fixture('outlook-teams'))?.link).toMatch(
      /^https:\/\/teams\.microsoft\.com\/l\/meetup-join\//,
    );
    expect(readInvitation(fixture('zoom-location'))?.link).toBe(
      'https://acme.zoom.us/j/1234567890?pwd=abc',
    );
    expect(readInvitation(fixture('room'))?.link).toBeNull();
    expect(meetingLink('see https://zoom.us.evil.test/j/1')).toBeNull();
    const [teams] = occurrencesBetween(
      mergeInvitation(null, fixture('outlook-teams')).ics,
      new Date('2026-01-01T00:00:00Z'),
      new Date('2026-02-01T00:00:00Z'),
    );
    expect(teams?.start).toEqual(new Date('2026-01-15T14:00:00Z'));
  });

  it('cancelling the series also cancels its moved occurrences', () => {
    const { ics } = merged('google-weekly', 'google-weekly-moved', 'google-weekly-cancel-all');
    expect(starts(ics)).toEqual([]);
  });

  it('an edit written in UTC still finds its occurrence', () => {
    // The moved 26 March occurrence, cancelled by a client that writes RECURRENCE-ID in UTC.
    const utcCancel = fixture('google-weekly-moved')
      .replace('METHOD:REQUEST', 'METHOD:CANCEL')
      .replace('RECURRENCE-ID;TZID=Europe/Paris:20260326T100000', 'RECURRENCE-ID:20260326T090000Z')
      .replace('SEQUENCE:1', 'SEQUENCE:2');
    const { ics } = merged('google-weekly', 'google-weekly-moved');
    const after = mergeInvitation(ics, utcCancel).ics;
    expect(starts(after, MARCH, new Date('2026-03-31T00:00:00Z'))).toEqual([
      '2026-03-19T09:00:00.000Z',
    ]);
  });

  it('a newer series update drops older edits it does not repeat', () => {
    const { ics } = merged('google-weekly', 'google-weekly-moved', 'google-weekly-seq2');
    const march = starts(ics, MARCH, new Date('2026-03-31T00:00:00Z'));
    expect(march).toEqual(['2026-03-19T10:00:00.000Z', '2026-03-26T10:00:00.000Z']);
  });

  it('only requests and cancellations are invitations', () => {
    const published = fixture('zoom-location').replace('METHOD:REQUEST', 'METHOD:PUBLISH');
    expect(readInvitation(published)).toBeNull();
  });

  it('an all-day event has no occurrence to join', () => {
    const allDay = fixture('zoom-location')
      .replace('DTSTART:20260115T130000Z', 'DTSTART;VALUE=DATE:20260115')
      .replace('DTEND:20260115T133000Z', 'DTEND;VALUE=DATE:20260116');
    const day = occurrencesBetween(
      mergeInvitation(null, allDay).ics,
      new Date('2026-01-14T00:00:00Z'),
      new Date('2026-01-17T00:00:00Z'),
    );
    expect(day).toEqual([]);
  });
});
