import ICAL from 'ical.js';
import { meetingLink } from './meeting-link.ts';
import { instantOf, zoneNamedBy } from './time.ts';

// Reading iCalendar text (RFC 5545). A meeting is one or more events with the same UID:
// the series itself, and the occurrences someone edited.

/** The calendar in the text; null when it isn't one. */
export function parseCalendar(ics: string): ICAL.Component | null {
  try {
    const calendar = new ICAL.Component(ICAL.parse(ics));
    // Times in the file name their zones; ical.js resolves them from what's registered.
    for (const zone of zonesOf(calendar)) ICAL.TimezoneService.register(zone);
    return calendar;
  } catch {
    return null;
  }
}

export const eventsOf = (calendar: ICAL.Component | null): ICAL.Component[] =>
  calendar?.getAllSubcomponents('vevent') ?? [];

export const zonesOf = (calendar: ICAL.Component | null): ICAL.Component[] =>
  calendar?.getAllSubcomponents('vtimezone') ?? [];

/** A property's text; null when it's missing or blank. */
export function textOf(component: ICAL.Component, name: string): string | null {
  const value = component.getFirstPropertyValue(name);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

export const methodOf = (calendar: ICAL.Component): string | undefined =>
  textOf(calendar, 'method')?.toUpperCase();

export const titleOf = (event: ICAL.Component): string => textOf(event, 'summary') ?? '';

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
