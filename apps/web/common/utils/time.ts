/** Every hour a briefing can arrive at. */
export const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export const hourLabel = (hour: number): string => `${String(hour).padStart(2, '0')}:00`;

export const briefingLabel = (hour: number | null): string =>
  hour === null ? 'Off' : hourLabel(hour);

/** A time zone as people say it: "Africa/Casablanca" → "Casablanca time". */
export const zoneLabel = (timezone: string): string =>
  `${timezone.split('/').at(-1)?.replaceAll('_', ' ')} time`;

/** A form's briefing hour: "8" → 8, "none" → null. */
export const readBriefingHour = (value: string): number | null =>
  value === 'none' ? null : Number(value);

const day = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
export const dayLabel = (date: Date): string => day.format(date);
