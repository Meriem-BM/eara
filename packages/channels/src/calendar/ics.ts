import { zonedInstant } from '@eara/connect';
import ICAL from 'ical.js';
import { meetingLink } from './meeting-link.ts';

// Reading iCalendar text (RFC 5545). A meeting is one or more events with the same UID:
// the series itself, and the occurrences someone edited.

/** The calendar in the text, or null when it isn't one. */
export function parseCalendar(ics: string): ICAL.Component | null {
  try {
    // Its time zones stay its own. Registering them in ical.js would share them with every
    // other company's meetings.
    return new ICAL.Component(ICAL.parse(ics));
  } catch {
    return null;
  }
}

export const eventsOf = (calendar: ICAL.Component | null): ICAL.Component[] =>
  calendar?.getAllSubcomponents('vevent') ?? [];

export const zonesOf = (calendar: ICAL.Component | null): ICAL.Component[] =>
  calendar?.getAllSubcomponents('vtimezone') ?? [];

/** A property's text, or null when it's missing or blank. */
export function textOf(component: ICAL.Component, name: string): string | null {
  const value = component.getFirstPropertyValue(name);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

export const methodOf = (calendar: ICAL.Component): string | undefined =>
  textOf(calendar, 'method')?.toUpperCase();

/** A meeting always has a title: its bot and its transcript are refused without one. */
const UNTITLED = 'Untitled meeting';

export const titleOf = (event: ICAL.Component): string => textOf(event, 'summary') ?? UNTITLED;

/** The link from the conference field, then the location, then the description. */
export const linkOf = (event: ICAL.Component): string | null =>
  meetingLink(textOf(event, 'x-google-conference')) ??
  meetingLink(textOf(event, 'location')) ??
  meetingLink(textOf(event, 'description'));

export function sequenceOf(event: ICAL.Component): number {
  const value = event.getFirstPropertyValue('sequence');
  return typeof value === 'number' ? value : 0;
}

export const isCancelled = (event: ICAL.Component): boolean =>
  textOf(event, 'status')?.toUpperCase() === 'CANCELLED';

/** The key of the series itself. */
export const SERIES = '';

/**
 * SERIES, or the instant of the occurrence the event edits: clients write the same
 * occurrence in different forms (UTC, or a named zone).
 */
export function keyOf(event: ICAL.Component): string {
  const property = event.getFirstProperty('recurrence-id');
  const value = property?.getFirstValue();
  if (property === null || !(value instanceof ICAL.Time)) return SERIES;
  return String(instantOf(value, zoneNamedBy(property)).getTime());
}

export const seriesOf = (events: readonly ICAL.Component[]): ICAL.Component | undefined =>
  events.find((event) => keyOf(event) === SERIES);

/** The zone a property names (ical.js forgets it when the file doesn't describe it). */
export function zoneNamedBy(property: ICAL.Property | null): string | null {
  const name = property?.getParameter('tzid');
  return typeof name === 'string' && name !== '' ? name : null;
}

/**
 * A time as an instant. A zone the file described (or UTC) converts directly. A zone it
 * only named is looked up by name, and a floating time is read as UTC.
 */
export function instantOf(time: ICAL.Time, zone: string | null): Date {
  const known = time.zone !== undefined && time.zone !== ICAL.Timezone.localTimezone;
  if (known) return time.toJSDate();
  const wall = Date.UTC(time.year, time.month - 1, time.day, time.hour, time.minute, time.second);
  if (zone === null) return new Date(wall);
  try {
    return zonedInstant(wall, zone);
  } catch {
    // Not a zone anyone knows.
    return new Date(wall);
  }
}
