import type { BriefingCandidate } from '@eara/core';

/** Whether a briefing is owed now: the local hour has come and none was sent today, there. */
export function briefingDue(
  candidate: BriefingCandidate,
  now: Date,
): { due: true; localDate: string } | { due: false } {
  const { date, hour } = localTime(now, candidate.timezone);
  if (hour < candidate.briefingHour || candidate.lastBriefingOn === date) return { due: false };
  return { due: true, localDate: date };
}

/** The date (YYYY-MM-DD) and hour (0–23) on the wall clock in that timezone. */
export function localTime(now: Date, timeZone: string): { date: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((candidate) => candidate.type === type)?.value ?? '';
  return { date: `${part('year')}-${part('month')}-${part('day')}`, hour: Number(part('hour')) };
}
