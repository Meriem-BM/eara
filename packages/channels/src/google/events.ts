import { EaraError } from '@eara/core';
import { z } from 'zod';
import type { GoogleEvent } from '../common/types/google.ts';
import type { HttpOptions } from '../common/types/http.ts';
import { jsonOf } from '../common/utils/http.ts';
import { askGoogle, unavailable } from './api.ts';

const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

const When = z.object({ dateTime: z.string().optional(), date: z.string().optional() });
const Item = z.looseObject({
  status: z.string().optional(),
  summary: z.string().optional(),
  iCalUID: z.string().optional(),
  start: When.optional(),
  end: When.optional(),
  attendees: z
    .array(z.looseObject({ email: z.string().optional(), displayName: z.string().optional() }))
    .optional(),
});
const Events = z.object({ items: z.array(Item).default([]) });

/** The primary calendar's events starting in [from, to), in start order. */
export async function eventsBetween(
  http: HttpOptions,
  accessToken: string,
  from: Date,
  to: Date,
): Promise<GoogleEvent[]> {
  const query = new URLSearchParams({
    timeMin: from.toISOString(),
    timeMax: to.toISOString(),
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '250',
  });
  const response = await askGoogle(http, `${EVENTS_URL}?${query}`, {
    method: 'GET',
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 401) throw new EaraError('forbidden', 'Calendar access was revoked');
  if (!response.ok) throw unavailable();
  const parsed = Events.safeParse(await jsonOf(response));
  if (!parsed.success) throw unavailable();
  return parsed.data.items
    .flatMap(toEvent)
    .toSorted((a, b) => a.start.getTime() - b.start.getTime());
}

/** Nothing for a cancelled event, or one without a time. */
function toEvent(item: z.infer<typeof Item>): GoogleEvent[] {
  const start = instantOf(item.start);
  const end = instantOf(item.end) ?? start;
  if (item.status === 'cancelled' || start === null || end === null) return [];
  return [
    {
      start,
      end,
      allDay: item.start?.dateTime === undefined,
      title: item.summary ?? '',
      attendees: (item.attendees ?? []).flatMap(({ email, displayName }) =>
        email === undefined ? [] : [{ name: displayName ?? null, email: email.toLowerCase() }],
      ),
      iCalUid: item.iCalUID ?? '',
    },
  ];
}

/** A Google time: an instant, or a whole day (its UTC midnight). */
function instantOf(when: z.infer<typeof When> | undefined): Date | null {
  const text = when?.dateTime ?? (when?.date === undefined ? undefined : `${when.date}T00:00:00Z`);
  if (text === undefined) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}
