import { type HttpOptions, jsonOf } from '@eara/connect';
import { EaraError } from '@eara/core';
import { z } from 'zod';
import { askGoogle, askGoogleOnce, unavailable } from '../api.ts';
import type { GoogleEvent, NewEvent } from './types.ts';

const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';

const When = z.object({ dateTime: z.string().optional(), date: z.string().optional() });
const Item = z.looseObject({
  id: z.string().optional(),
  status: z.string().optional(),
  summary: z.string().optional(),
  iCalUID: z.string().optional(),
  start: When.optional(),
  end: When.optional(),
  attendees: z
    .array(
      z.looseObject({
        email: z.string().optional(),
        displayName: z.string().optional(),
        /** True for whoever's calendar this is. */
        self: z.boolean().optional(),
        responseStatus: z.string().optional(),
      }),
    )
    .optional(),
});
const Events = z.object({ items: z.array(Item).default([]) });

/**
 * The primary calendar's events starting in [from, to), and whole-day ones that cover any of it.
 * In start order, without declined ones.
 */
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
  return (
    parsed.data.items
      .filter((item) => !declined(item))
      .flatMap(toEvent)
      // Google lists what is still going on at `from` too.
      .filter(({ start, allDay }) => allDay || start >= from)
      .toSorted((a, b) => a.start.getTime() - b.start.getTime())
  );
}

/** Adds an event under its id. A 409 means one with that id exists, and that one is returned. */
export async function insertEvent(
  http: HttpOptions,
  accessToken: string,
  event: NewEvent,
): Promise<GoogleEvent> {
  const response = await askGoogleOnce(http, `${EVENTS_URL}?sendUpdates=all`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      id: event.id,
      summary: event.title,
      start: { dateTime: event.start.toISOString() },
      end: { dateTime: event.end.toISOString() },
      attendees: event.attendees.map((email) => ({ email })),
    }),
  });
  if (response.status === 401) throw new EaraError('forbidden', 'Calendar access was revoked');
  if (response.status === 409) {
    const made = await eventById(http, accessToken, event.id);
    if (made === null) throw unavailable();
    return made;
  }
  if (!response.ok) throw unavailable();
  const made = eventOf(await jsonOf(response));
  if (made === null) throw unavailable();
  return made;
}

/** The event with that id, or null when there is none (or it was cancelled). */
export async function eventById(
  http: HttpOptions,
  accessToken: string,
  id: string,
): Promise<GoogleEvent | null> {
  const response = await askGoogle(http, `${EVENTS_URL}/${encodeURIComponent(id)}`, {
    method: 'GET',
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (response.status === 401) throw new EaraError('forbidden', 'Calendar access was revoked');
  if (response.status === 404 || response.status === 410) return null;
  if (!response.ok) throw unavailable();
  return eventOf(await jsonOf(response));
}

const eventOf = (body: unknown): GoogleEvent | null => {
  const parsed = Item.safeParse(body);
  return parsed.success ? (toEvent(parsed.data)[0] ?? null) : null;
};

/** The person whose calendar it is said no. */
const declined = (item: z.infer<typeof Item>): boolean =>
  item.attendees?.some(({ self, responseStatus }) => self && responseStatus === 'declined') ??
  false;

/** Nothing for a cancelled event, or one without a time. */
function toEvent(item: z.infer<typeof Item>): GoogleEvent[] {
  const start = instantOf(item.start);
  const end = instantOf(item.end) ?? start;
  if (item.status === 'cancelled' || start === null || end === null) return [];
  return [
    {
      id: item.id ?? '',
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
