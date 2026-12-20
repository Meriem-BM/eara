// Local times in a time zone, as instants and back, with the standard library only.

/** How far the zone is ahead of UTC at that instant, in ms. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const local = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return local - instant;
}

/** The instant a wall-clock time on a day (YYYY-MM-DD, HH:MM) is in the zone; null when malformed. */
export function instantIn(date: string, time: string, timeZone: string): Date | null {
  const [, y, mo, d] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) ?? [];
  const [, h, mi] = /^(\d{2}):(\d{2})$/.exec(time) ?? [];
  if (
    y === undefined ||
    mo === undefined ||
    d === undefined ||
    h === undefined ||
    mi === undefined
  ) {
    return null;
  }
  const wall = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
  // Twice: the offset at the guess can differ from the offset at the answer near a change.
  const first = wall - offsetAt(wall, timeZone);
  return new Date(wall - offsetAt(first, timeZone));
}

/** "Wed 13 Jan" and "15:00", as the zone shows that instant. */
export function dayAndTime(instant: Date, timeZone: string): { day: string; time: string } {
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(instant)
    .replace(',', '');
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(instant);
  return { day, time };
}
