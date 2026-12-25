import ICAL from 'ical.js';
import {
  eventsOf,
  isCancelled,
  keyOf,
  methodOf,
  parseCalendar,
  SERIES,
  sequenceOf,
  seriesOf,
  textOf,
  zonesOf,
} from './ics.ts';

// One meeting (one UID) arrives over time as several emails, as Google, Outlook and Zoom
// send them: the meeting, then edits to the whole series or to one occurrence, then
// cancellations. They are merged into one calendar text, which is what gets stored.

/** A stored invitation with an update applied. */
export interface MergedInvitation {
  ics: string;
  changed: boolean;
  /** False once the whole meeting is cancelled. */
  active: boolean;
}

/** A meeting's events by key: the series, and each edited occurrence. */
type Events = Map<string, ICAL.Component>;

/**
 * Applies an incoming invitation to the stored one. Each event (the series, or one
 * occurrence) replaces the stored one only if it isn't older (SEQUENCE): mail arrives
 * out of order. A cancellation marks its event cancelled.
 */
export function mergeInvitation(stored: string | null, incoming: string): MergedInvitation {
  const before = stored === null ? null : parseCalendar(stored);
  const update = parseCalendar(incoming);
  const events: Events = new Map(eventsOf(before).map((event) => [keyOf(event), event]));
  const updates = eventsOf(update);

  const dropped = dropOldEdits(events, updates);
  const replaced = replaceEvents(events, updates, update !== null && methodOf(update) === 'CANCEL');

  const zones = new Map(
    [...zonesOf(before), ...zonesOf(update)].map((zone) => [textOf(zone, 'tzid') ?? '', zone]),
  );
  return {
    ics: calendarText([...zones.values(), ...events.values()]),
    changed: dropped || replaced,
    active: isActive(events),
  };
}

/**
 * A newer version of the whole series replaces the edits it doesn't repeat, as
 * calendars do when a series changes. True when any was dropped.
 */
function dropOldEdits(events: Events, updates: readonly ICAL.Component[]): boolean {
  const series = seriesOf(updates);
  const stored = events.get(SERIES);
  if (series === undefined) return false;
  if (stored !== undefined && sequenceOf(series) <= sequenceOf(stored)) return false;

  const repeated = new Set(updates.map(keyOf));
  let dropped = false;
  for (const [key, event] of events) {
    if (key === SERIES || repeated.has(key) || sequenceOf(event) >= sequenceOf(series)) continue;
    events.delete(key);
    dropped = true;
  }
  return dropped;
}

/** True when any event is new or different. */
function replaceEvents(
  events: Events,
  updates: readonly ICAL.Component[],
  cancelling: boolean,
): boolean {
  let changed = false;
  for (const event of updates) {
    const key = keyOf(event);
    const current = events.get(key);
    if (current !== undefined && sequenceOf(current) > sequenceOf(event)) continue;
    if (cancelling) event.updatePropertyWithValue('status', 'CANCELLED');
    if (current?.toString() === event.toString()) continue;
    events.set(key, event);
    changed = true;
  }
  return changed;
}

/** A cancelled series is over, whatever its edits say. */
function isActive(events: Events): boolean {
  const series = events.get(SERIES);
  return series === undefined
    ? [...events.values()].some((event) => !isCancelled(event))
    : !isCancelled(series);
}

function calendarText(parts: readonly ICAL.Component[]): string {
  const calendar = new ICAL.Component('vcalendar');
  calendar.addPropertyWithValue('prodid', '-//Eara//Invitations//EN');
  calendar.addPropertyWithValue('version', '2.0');
  for (const part of parts) calendar.addSubcomponent(part);
  return calendar.toString();
}
