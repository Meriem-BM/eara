import ICAL from 'ical.js';
import { meetingLink } from './meeting-link.ts';

// Meeting invitations (iCalendar, RFC 5545 and 5546), as Google, Outlook and Zoom
// send them. One event (one UID) arrives over time as several emails: the meeting,
// then edits to the whole series or to one occurrence, then cancellations. They are
// merged into one calendar text per UID, which is what gets stored; occurrences are
// worked out from it when needed.

export interface Invitation {
  uid: string;
  method: 'REQUEST' | 'CANCEL';
  title: string;
  /** Where to join: null when it has no Meet, Zoom or Teams link. */
  link: string | null;
  /** The organizer's address, lowercased. */
  organizer: string | null;
}

export interface Occurrence {
  start: Date;
  end: Date;
  link: string | null;
  title: string;
}

/** Past this many occurrences of one series, the rest are not looked at. */
const MAX_OCCURRENCES = 5000;

function parse(ics: string): ICAL.Component | null {
  try {
    const root = new ICAL.Component(ICAL.parse(ics));
    // Times in the file name their zones; ical.js resolves them from what's registered.
    for (const zone of root.getAllSubcomponents('vtimezone')) {
      ICAL.TimezoneService.register(zone);
    }
    return root;
  } catch {
    return null;
  }
}

const text = (component: ICAL.Component, name: string): string | null => {
  const value = component.getFirstPropertyValue(name);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
};

/** The link from the conference field, then the location, then the description. */
const linkOf = (event: ICAL.Component): string | null =>
  meetingLink(text(event, 'x-google-conference')) ??
  meetingLink(text(event, 'location')) ??
  meetingLink(text(event, 'description'));

const sequenceOf = (event: ICAL.Component): number => {
  const value = event.getFirstPropertyValue('sequence');
  return typeof value === 'number' ? value : 0;
};

/** The zone a property names (ical.js forgets it when the file doesn't describe it). */
const zoneParam = (property: ICAL.Property | null): string | null => {
  const tzid = property?.getParameter('tzid');
  return typeof tzid === 'string' && tzid !== '' ? tzid : null;
};

/**
 * '' for the series itself, else the instant of the occurrence the component edits:
 * clients write the same occurrence in different forms (UTC, or a named zone).
 */
function keyOf(event: ICAL.Component): string {
  const property = event.getFirstProperty('recurrence-id');
  const value = property?.getFirstValue();
  if (property === null || !(value instanceof ICAL.Time)) return '';
  return String(instant(value, zoneParam(property)).getTime());
}

/** The zone the event's start names. */
const zoneOf = (event: ICAL.Component): string | null =>
  zoneParam(event.getFirstProperty('dtstart'));

const cancelled = (event: ICAL.Component): boolean =>
  text(event, 'status')?.toUpperCase() === 'CANCELLED';

/**
 * A time as an instant. A zone the file described (or UTC) converts directly; a zone it
 * only named is looked up by name; a floating time is read as UTC.
 */
function instant(time: ICAL.Time, tzid: string | null): Date {
  const known = time.zone !== undefined && time.zone !== ICAL.Timezone.localTimezone;
  if (known || tzid === null) {
    return known
      ? time.toJSDate()
      : new Date(
          Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second),
        );
  }
  return zoned(time, tzid);
}

/** The instant a local wall time in an IANA zone names (two passes cover DST). */
function zoned(time: ICAL.Time, tzid: string): Date {
  const wall = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
  let guess = wall;
  try {
    for (let pass = 0; pass < 2; pass++) {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tzid,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      }).formatToParts(new Date(guess));
      const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
      const shown = Date.UTC(
        part('year'),
        part('month') - 1,
        part('day'),
        part('hour'),
        part('minute'),
        part('second'),
      );
      guess += wall - shown;
    }
  } catch {
    return new Date(wall);
  }
  return new Date(guess);
}

/** What an invitation is about; null when it holds no event. */
export function readInvitation(ics: string): Invitation | null {
  const root = parse(ics);
  if (root === null) return null;
  // Only a request or a cancellation is an invitation: an exported event, a ticket or
  // an RSVP is an ordinary attachment.
  const method = text(root, 'method')?.toUpperCase();
  if (method !== 'REQUEST' && method !== 'CANCEL') return null;
  const events = root.getAllSubcomponents('vevent');
  const event = events.find((candidate) => keyOf(candidate) === '') ?? events[0];
  if (event === undefined) return null;
  const uid = text(event, 'uid');
  if (uid === null) return null;
  const organizer = text(event, 'organizer');
  return {
    uid,
    method,
    title: text(event, 'summary') ?? '',
    link: events.map(linkOf).find((link) => link !== null) ?? null,
    organizer: organizer === null ? null : organizer.replace(/^mailto:/i, '').toLowerCase(),
  };
}

/** The organizer of a stored invitation (any version), lowercased; null when none. */
export function organizerOf(ics: string): string | null {
  const root = parse(ics);
  const events = root?.getAllSubcomponents('vevent') ?? [];
  const event = events.find((candidate) => keyOf(candidate) === '') ?? events[0];
  const organizer = event === undefined ? null : text(event, 'organizer');
  return organizer === null ? null : organizer.replace(/^mailto:/i, '').toLowerCase();
}

/**
 * Applies an incoming invitation to the stored one. Each event component (the series,
 * or one occurrence) replaces the stored one only if it isn't older (SEQUENCE): mail
 * arrives out of order. A cancellation marks its component cancelled.
 */
export function mergeInvitation(
  stored: string | null,
  incoming: string,
): { ics: string; changed: boolean; active: boolean } {
  const before = stored === null ? null : parse(stored);
  const update = parse(incoming);
  const events = new Map<string, ICAL.Component>();
  const zones = new Map<string, ICAL.Component>();
  for (const root of [before, update]) {
    for (const zone of root?.getAllSubcomponents('vtimezone') ?? []) {
      zones.set(text(zone, 'tzid') ?? '', zone);
    }
  }
  for (const event of before?.getAllSubcomponents('vevent') ?? []) events.set(keyOf(event), event);

  let changed = false;
  const cancelling = update !== null && text(update, 'method')?.toUpperCase() === 'CANCEL';
  const updates = update?.getAllSubcomponents('vevent') ?? [];
  // A newer version of the whole series replaces the edits it doesn't repeat, as
  // calendars do when a series changes.
  const series = updates.find((event) => keyOf(event) === '');
  const storedSeries = events.get('');
  if (
    series !== undefined &&
    (storedSeries === undefined || sequenceOf(series) > sequenceOf(storedSeries))
  ) {
    const repeated = new Set(updates.map(keyOf));
    for (const [key, event] of events) {
      if (key !== '' && !repeated.has(key) && sequenceOf(event) < sequenceOf(series)) {
        events.delete(key);
        changed = true;
      }
    }
  }
  for (const event of updates) {
    const key = keyOf(event);
    const current = events.get(key);
    if (current !== undefined && sequenceOf(current) > sequenceOf(event)) continue;
    if (cancelling) event.updatePropertyWithValue('status', 'CANCELLED');
    if (current?.toString() === event.toString()) continue;
    events.set(key, event);
    changed = true;
  }

  const calendar = new ICAL.Component('vcalendar');
  calendar.addPropertyWithValue('prodid', '-//Eara//Invitations//EN');
  calendar.addPropertyWithValue('version', '2.0');
  for (const zone of zones.values()) calendar.addSubcomponent(zone);
  for (const event of events.values()) calendar.addSubcomponent(event);

  const master = events.get('');
  const active =
    master === undefined
      ? [...events.values()].some((event) => !cancelled(event))
      : !cancelled(master);
  return { ics: calendar.toString(), changed, active };
}

/** The meeting's occurrences starting in [from, to]: edits applied, cancellations left out. */
export function occurrencesBetween(ics: string, from: Date, to: Date): Occurrence[] {
  const root = parse(ics);
  if (root === null) return [];
  const components = root.getAllSubcomponents('vevent');
  const series = components.find((event) => keyOf(event) === '');
  // A cancelled series cancels every occurrence, edited ones included.
  if (series !== undefined && cancelled(series)) return [];
  const edits = components.filter((event) => keyOf(event) !== '');
  const found: Occurrence[] = [];

  const add = (event: ICAL.Component, start: Date, end: Date) => {
    if (cancelled(event) || start < from || start > to) return;
    found.push({ start, end, link: linkOf(event), title: text(event, 'summary') ?? '' });
  };

  for (const edit of edits) {
    const event = new ICAL.Event(edit);
    if (event.startDate.isDate) continue;
    const zone = zoneOf(edit);
    add(edit, instant(event.startDate, zone), instant(event.endDate, zone));
  }

  // A whole-day event has no time to join at.
  if (series !== undefined && !new ICAL.Event(series).startDate.isDate) {
    const event = new ICAL.Event(series);
    const zone = zoneOf(series);
    const edited = new Set(edits.map(keyOf));
    const length =
      instant(event.endDate, zone).getTime() - instant(event.startDate, zone).getTime();
    const iterator = event.iterator();
    for (let count = 0; count < MAX_OCCURRENCES; count++) {
      const next = iterator.next();
      if (next === undefined || next === null) break;
      const start = instant(next, zone);
      if (start > to) break;
      if (edited.has(String(start.getTime()))) continue;
      add(series, start, new Date(start.getTime() + length));
    }
  }
  return found.toSorted((a, b) => a.start.getTime() - b.start.getTime());
}
