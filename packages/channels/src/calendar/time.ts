import ICAL from 'ical.js';
import { zonedInstant } from '../common/utils/time-zone.ts';

/** The zone a property names (ical.js forgets it when the file doesn't describe it). */
export function zoneNamedBy(property: ICAL.Property | null): string | null {
  const name = property?.getParameter('tzid');
  return typeof name === 'string' && name !== '' ? name : null;
}

/**
 * A time as an instant. A zone the file described (or UTC) converts directly; a zone it
 * only named is looked up by name; a floating time is read as UTC.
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
