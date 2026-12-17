import { EaraError } from '@eara/core';
import { z } from 'zod';

// Google sign-in (OAuth, offline: a refresh token) and the Calendar API, read-only.
// No error raised here carries a URL, a token, a code or a response body.

/** Read-only access to events: the narrowest scope that lists a day's meetings. */
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const MAX_RETRIES = 2;
const BACKOFF_MS = 500;

export interface GoogleEvent {
  start: Date;
  end: Date;
  /** A whole-day event: its times are the day's UTC bounds. */
  allDay: boolean;
  title: string;
  attendees: { name: string | null; email: string }[];
  iCalUid: string;
}

export interface GoogleClient {
  authUrl(state: string): string;
  /** The refresh token and the Google account's email, from the code Google sent back. */
  exchange(code: string): Promise<{ refreshToken: string; email: string }>;
  /** A short-lived access token; `forbidden` once the person revoked access. */
  accessToken(refreshToken: string): Promise<string>;
  revoke(refreshToken: string): Promise<void>;
  /** The primary calendar's events starting in [from, to), in start order. */
  events(accessToken: string, from: Date, to: Date): Promise<GoogleEvent[]>;
}

export interface GoogleClientOptions {
  clientId: string;
  clientSecret: string;
  /** Where Google sends the browser back: the web app's callback page. */
  redirectUrl: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const Tokens = z.object({
  refresh_token: z.string().min(1),
  id_token: z.string().min(1),
  scope: z.string(),
});
const Access = z.object({ access_token: z.string().min(1) });
const Refusal = z.object({ error: z.string() });
const IdClaims = z.object({ email: z.string().min(3) });
const When = z.object({ dateTime: z.string().optional(), date: z.string().optional() });
const Events = z.object({
  items: z
    .array(
      z.looseObject({
        status: z.string().optional(),
        summary: z.string().optional(),
        iCalUID: z.string().optional(),
        start: When.optional(),
        end: When.optional(),
        attendees: z
          .array(
            z.looseObject({ email: z.string().optional(), displayName: z.string().optional() }),
          )
          .optional(),
      }),
    )
    .default([]),
});

/** An ID token's claims, or null when it isn't one (never an error quoting it). */
function claimsOf(idToken: string): unknown {
  try {
    return JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const unavailable = () => new EaraError('channel_unavailable', 'Google did not accept the request');

/** A Google time: an instant, or a whole day (its UTC midnight). */
const instant = (when: z.infer<typeof When> | undefined): Date | null => {
  const text = when?.dateTime ?? (when?.date === undefined ? undefined : `${when.date}T00:00:00Z`);
  if (text === undefined) return null;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
};

export function createGoogleClient(options: GoogleClientOptions): GoogleClient {
  const sleep = options.sleep ?? wait;

  /** The response, retried on network failures, 429 and 5xx; a refusal is returned as is. */
  async function request(url: string, init: RequestInit): Promise<Response> {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      if (attempt > 0) await sleep(BACKOFF_MS * 2 ** (attempt - 1));
      let response: Response;
      try {
        response = await options.fetch(url, {
          ...init,
          signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
        });
      } catch {
        continue;
      }
      if (response.status !== 429 && response.status < 500) return response;
    }
    throw unavailable();
  }

  const form = (fields: Record<string, string>): RequestInit => ({
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });

  const json = async (response: Response): Promise<unknown> => response.json().catch(() => null);

  return {
    authUrl: (state) => {
      const url = new URL(AUTH_URL);
      url.search = new URLSearchParams({
        client_id: options.clientId,
        redirect_uri: options.redirectUrl,
        response_type: 'code',
        scope: ['openid', 'email', CALENDAR_SCOPE].join(' '),
        access_type: 'offline',
        prompt: 'consent',
        state,
      }).toString();
      return url.toString();
    },
    exchange: async (code) => {
      const response = await request(
        TOKEN_URL,
        form({
          code,
          client_id: options.clientId,
          client_secret: options.clientSecret,
          redirect_uri: options.redirectUrl,
          grant_type: 'authorization_code',
        }),
      );
      if (!response.ok) throw new EaraError('invalid_input', 'Google refused the sign-in');
      const tokens = Tokens.safeParse(await json(response));
      if (!tokens.success) throw unavailable();
      // The person can untick calendar access on Google's screen.
      if (!tokens.data.scope.split(' ').includes(CALENDAR_SCOPE)) {
        throw new EaraError('invalid_input', 'Calendar access was not granted');
      }
      // Straight from Google's token endpoint over TLS: its claims need no signature check.
      const claims = IdClaims.safeParse(claimsOf(tokens.data.id_token));
      if (!claims.success) throw unavailable();
      return { refreshToken: tokens.data.refresh_token, email: claims.data.email.toLowerCase() };
    },
    accessToken: async (refreshToken) => {
      const response = await request(
        TOKEN_URL,
        form({
          refresh_token: refreshToken,
          client_id: options.clientId,
          client_secret: options.clientSecret,
          grant_type: 'refresh_token',
        }),
      );
      const body = await json(response);
      if (!response.ok) {
        if (Refusal.safeParse(body).data?.error === 'invalid_grant') {
          throw new EaraError('forbidden', 'Calendar access was revoked');
        }
        throw unavailable();
      }
      const access = Access.safeParse(body);
      if (!access.success) throw unavailable();
      return access.data.access_token;
    },
    revoke: async (refreshToken) => {
      const response = await request(REVOKE_URL, form({ token: refreshToken }));
      // 400: already revoked or expired, which is what was wanted.
      if (!response.ok && response.status !== 400) throw unavailable();
    },
    events: async (accessToken, from, to) => {
      const url = new URL(EVENTS_URL);
      url.search = new URLSearchParams({
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '250',
      }).toString();
      const response = await request(url.toString(), {
        method: 'GET',
        headers: { authorization: `Bearer ${accessToken}` },
      });
      if (response.status === 401) throw new EaraError('forbidden', 'Calendar access was revoked');
      if (!response.ok) throw unavailable();
      const parsed = Events.safeParse(await json(response));
      if (!parsed.success) throw unavailable();
      const events: GoogleEvent[] = [];
      for (const item of parsed.data.items) {
        const start = instant(item.start);
        const end = instant(item.end) ?? start;
        if (item.status === 'cancelled' || start === null || end === null) continue;
        events.push({
          start,
          end,
          allDay: item.start?.dateTime === undefined,
          title: item.summary ?? '',
          attendees: (item.attendees ?? []).flatMap((attendee) =>
            attendee.email === undefined
              ? []
              : [{ name: attendee.displayName ?? null, email: attendee.email.toLowerCase() }],
          ),
          iCalUid: item.iCalUID ?? '',
        });
      }
      return events.toSorted((a, b) => a.start.getTime() - b.start.getTime());
    },
  };
}
