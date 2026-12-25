import type ICAL from 'ical.js';
import { eventsOf, linkOf, methodOf, parseCalendar, seriesOf, textOf, titleOf } from './ics.ts';

export interface Invitation {
  uid: string;
  method: 'REQUEST' | 'CANCEL';
  title: string;
  /** Where to join: null when it has no Meet, Zoom or Teams link. */
  link: string | null;
  /** The organizer's address, lowercased. */
  organizer: string | null;
}

/** What an invitation is about, or null when it holds no event. */
export function readInvitation(ics: string): Invitation | null {
  const calendar = parseCalendar(ics);
  if (calendar === null) return null;
  // Only a request or a cancellation is an invitation: an exported event, a ticket or
  // an RSVP is an ordinary attachment.
  const method = methodOf(calendar);
  if (method !== 'REQUEST' && method !== 'CANCEL') return null;
  const events = eventsOf(calendar);
  const event = mainEvent(events);
  if (event === undefined) return null;
  const uid = textOf(event, 'uid');
  if (uid === null) return null;
  return {
    uid,
    method,
    title: titleOf(event),
    link: events.map(linkOf).find((link) => link !== null) ?? null,
    organizer: organizer(event),
  };
}

/** The organizer of a stored invitation (any version), lowercased, or null when there is none. */
export function organizerOf(ics: string): string | null {
  const event = mainEvent(eventsOf(parseCalendar(ics)));
  return event === undefined ? null : organizer(event);
}

/** The series, or an edited occurrence when that is all there is. */
const mainEvent = (events: readonly ICAL.Component[]) => seriesOf(events) ?? events[0];

const organizer = (event: ICAL.Component): string | null =>
  textOf(event, 'organizer')
    ?.replace(/^mailto:/i, '')
    .toLowerCase() ?? null;
