export const hourLabel = (hour: number): string => `${String(hour).padStart(2, '0')}:00`;

/** A form's briefing hour: "8" → 8, "none" → null. */
export const readBriefingHour = (value: string): number | null =>
  value === 'none' ? null : Number(value);

const day = new Intl.DateTimeFormat('en', { dateStyle: 'medium' });
export const dayLabel = (date: Date): string => day.format(date);
