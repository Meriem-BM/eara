import ICAL from 'ical.js';
import {
  eventsOf,
  instantOf,
  isCancelled,
  keyOf,
  linkOf,
  parseCalendar,
  SERIES,
  seriesOf,
  titleOf,
  zoneNamedBy,
} from './ics.ts';

export interface Occurrence {
  start: Date;
  end: Date;
  link: string | null;
  title: string;
}

/** Past this many occurrences of one series, the rest are not looked at. */
const MAX_OCCURRENCES = 5000;

/** The meeting's occurrences starting in [from, to]: edits applied, cancellations left out. */
export function occurrencesBetween(ics: string, from: Date, to: Date): Occurrence[] {
  const events = eventsOf(parseCalendar(ics));
  const series = seriesOf(events);
  // A cancelled series cancels every occurrence, edited ones included.
  if (series !== undefined && isCancelled(series)) return [];

  const edits = events.filter((event) => keyOf(event) !== SERIES);
  const edited = new Set(edits.map(keyOf));
  const repeated = series === undefined ? [] : repeats(series, to);
  return [
    ...edits.filter((edit) => !isCancelled(edit)).flatMap(single),
    ...repeated.filter(({ start }) => !edited.has(String(start.getTime()))),
  ]
    .filter(({ start }) => start >= from && start <= to)
    .toSorted((a, b) => a.start.getTime() - b.start.getTime());
}

/** The event's own time, or nothing for a whole-day event, which has no time to join at. */
function single(component: ICAL.Component): Occurrence[] {
  const event = new ICAL.Event(component);
  if (event.startDate.isDate) return [];
  const zone = zoneNamedBy(component.getFirstProperty('dtstart'));
  return [
    {
      start: instantOf(event.startDate, zone),
      end: instantOf(event.endDate, zone),
      link: linkOf(component),
      title: titleOf(component),
    },
  ];
}

/** Every time the series repeats, up to `to`. */
function repeats(series: ICAL.Component, to: Date): Occurrence[] {
  const [first] = single(series);
  if (first === undefined) return [];
  const length = first.end.getTime() - first.start.getTime();
  const zone = zoneNamedBy(series.getFirstProperty('dtstart'));
  const times = new ICAL.Event(series).iterator();
  const found: Occurrence[] = [];
  for (let count = 0; count < MAX_OCCURRENCES; count += 1) {
    const next = times.next();
    if (next === undefined || next === null) break;
    const start = instantOf(next, zone);
    if (start > to) break;
    found.push({ ...first, start, end: new Date(start.getTime() + length) });
  }
  return found;
}
