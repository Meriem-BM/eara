import { randomBytes } from 'node:crypto';
import { readState, signState } from '@eara/connect';
import { createGoogleClient } from '@integrations/google/calendar/client.ts';
import { describe, expect, it } from 'vitest';

// Google sign-in (calendar events) and the calendar itself, at fetch.

const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const READ_ONLY = 'https://www.googleapis.com/auth/calendar.events.readonly';
const idToken = (email: string) =>
  ['h', Buffer.from(JSON.stringify({ email })).toString('base64url'), 's'].join('.');

function clientFor(reply: (url: string, init: RequestInit) => Response) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const client = createGoogleClient({
    clientId: 'client-1',
    clientSecret: 'secret-1',
    redirectUrl: 'https://app.test/calendar/google/callback',
    fetch: async (url, init) => {
      calls.push({ url, init });
      return reply(url, init);
    },
    sleep: async () => {},
  });
  return { client, calls };
}

describe('Google', () => {
  it('the sign-in URL asks for calendar events access offline', () => {
    const { client } = clientFor(() => new Response(''));
    const url = new URL(client.authUrl('state-1'));
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('scope')?.split(' ')).toEqual(['openid', 'email', SCOPE]);
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
    expect(url.searchParams.get('state')).toBe('state-1');
    expect(url.searchParams.get('redirect_uri')).toBe('https://app.test/calendar/google/callback');
  });

  it('exchanges the code for the refresh token and the account’s email', async () => {
    const { client } = clientFor(
      () =>
        new Response(
          JSON.stringify({
            access_token: 'a',
            refresh_token: 'r-1',
            id_token: idToken('ada@gmail.test'),
            scope: `openid email ${SCOPE}`,
          }),
        ),
    );
    expect(await client.exchange('code-1')).toEqual({
      refreshToken: 'r-1',
      email: 'ada@gmail.test',
      canWrite: true,
    });
  });

  it('a sign-in that granted only reading is kept, unable to book', async () => {
    const { client } = clientFor(
      () =>
        new Response(
          JSON.stringify({
            access_token: 'a',
            refresh_token: 'r-1',
            id_token: idToken('ada@gmail.test'),
            scope: `openid email ${READ_ONLY}`,
          }),
        ),
    );
    expect(await client.exchange('code-1')).toMatchObject({ canWrite: false });
  });

  const created = {
    id: 'k123',
    status: 'confirmed',
    summary: 'Pricing review',
    start: { dateTime: '2027-01-13T14:00:00Z' },
    end: { dateTime: '2027-01-13T14:30:00Z' },
    attendees: [{ email: 'ana@acme.test', displayName: 'Ana' }],
  };
  const booking = {
    id: 'k123',
    title: 'Pricing review',
    start: new Date('2027-01-13T14:00:00Z'),
    end: new Date('2027-01-13T14:30:00Z'),
    attendees: ['ana@acme.test'],
  };

  it('books with the key as the event id, inviting by address', async () => {
    const { client, calls } = clientFor(() => new Response(JSON.stringify(created)));
    const event = await client.insertEvent('access-1', booking);
    expect(event).toMatchObject({ id: 'k123', title: 'Pricing review' });
    const [call] = calls;
    const url = new URL(call?.url ?? '');
    expect(url.pathname).toBe('/calendar/v3/calendars/primary/events');
    expect(url.searchParams.get('sendUpdates')).toBe('all');
    expect(call?.init.method).toBe('POST');
    expect(JSON.parse(String(call?.init.body))).toEqual({
      id: 'k123',
      summary: 'Pricing review',
      start: { dateTime: '2027-01-13T14:00:00.000Z' },
      end: { dateTime: '2027-01-13T14:30:00.000Z' },
      attendees: [{ email: 'ana@acme.test' }],
    });
  });

  it('a 409 for that id returns the event already made', async () => {
    const { client, calls } = clientFor((_url, init) =>
      init.method === 'POST'
        ? new Response('{}', { status: 409 })
        : new Response(JSON.stringify(created)),
    );
    expect(await client.insertEvent('access-1', booking)).toMatchObject({ id: 'k123' });
    expect(calls.at(-1)?.url).toContain('/events/k123');
  });

  it('a write is not retried on a 503', async () => {
    const { client, calls } = clientFor(() => new Response('', { status: 503 }));
    await expect(client.insertEvent('access-1', booking)).rejects.toMatchObject({
      code: 'unavailable',
    });
    expect(calls).toHaveLength(1);
  });

  it('an event looked up by a key never used is none', async () => {
    const { client } = clientFor(() => new Response('{}', { status: 404 }));
    expect(await client.eventById('access-1', 'k404')).toBeNull();
  });

  it('refuses a sign-in where calendar access was not granted', async () => {
    const { client } = clientFor(
      () =>
        new Response(
          JSON.stringify({
            access_token: 'a',
            refresh_token: 'r-1',
            id_token: idToken('ada@gmail.test'),
            scope: 'openid email',
          }),
        ),
    );
    await expect(client.exchange('code-1')).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('a refused refresh token is a forbidden error', async () => {
    const { client } = clientFor(
      () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }),
    );
    await expect(client.accessToken('r-1')).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('Google not answering, or answering with a server error, is unavailable', async () => {
    const down = clientFor(() => new Response('', { status: 503 }));
    await expect(down.client.accessToken('r-1')).rejects.toMatchObject({ code: 'unavailable' });
    expect(down.calls).toHaveLength(3);
    const offline = createGoogleClient({
      clientId: 'client-1',
      clientSecret: 'secret-1',
      redirectUrl: 'https://app.test/calendar/google/callback',
      fetch: async () => {
        throw new Error('getaddrinfo ENOTFOUND');
      },
      sleep: async () => {},
    });
    await expect(offline.accessToken('r-1')).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('events come back in order without cancelled ones', async () => {
    const { client, calls } = clientFor(
      () =>
        new Response(
          JSON.stringify({
            items: [
              {
                status: 'confirmed',
                summary: 'Standup',
                iCalUID: 'u1',
                start: { dateTime: '2026-03-19T09:00:00Z' },
                end: { dateTime: '2026-03-19T09:15:00Z' },
                attendees: [
                  { email: 'bo@acme.test', displayName: 'Bo' },
                  { email: 'nova@assistant.test' },
                ],
              },
              { status: 'cancelled', iCalUID: 'u2', start: { dateTime: '2026-03-19T10:00:00Z' } },
              {
                status: 'confirmed',
                summary: 'Offsite',
                iCalUID: 'u3',
                start: { date: '2026-03-19' },
                end: { date: '2026-03-20' },
              },
            ],
          }),
        ),
    );
    const events = await client.events(
      'access-1',
      new Date('2026-03-19T00:00:00Z'),
      new Date('2026-03-20T00:00:00Z'),
    );
    expect(events).toEqual([
      {
        start: new Date('2026-03-19T00:00:00Z'),
        end: new Date('2026-03-20T00:00:00Z'),
        allDay: true,
        title: 'Offsite',
        attendees: [],
        iCalUid: 'u3',
        id: '',
      },
      {
        start: new Date('2026-03-19T09:00:00Z'),
        end: new Date('2026-03-19T09:15:00Z'),
        allDay: false,
        title: 'Standup',
        attendees: [
          { name: 'Bo', email: 'bo@acme.test' },
          { name: null, email: 'nova@assistant.test' },
        ],
        iCalUid: 'u1',
        id: '',
      },
    ]);
    const url = new URL(calls[0]?.url ?? '');
    expect(url.pathname).toBe('/calendar/v3/calendars/primary/events');
    expect(url.searchParams.get('singleEvents')).toBe('true');
    expect(new Headers(calls[0]?.init.headers).get('authorization')).toBe('Bearer access-1');
  });

  it('leaves out a meeting the person declined, not one a guest did', async () => {
    const invited = (summary: string, own: string, guest: string) => ({
      summary,
      start: { dateTime: '2026-03-19T09:00:00Z' },
      attendees: [
        { email: 'ada@acme.test', self: true, responseStatus: own },
        { email: 'bo@acme.test', responseStatus: guest },
      ],
    });
    const { client } = clientFor(() =>
      Response.json({
        items: [
          invited('Declined', 'declined', 'accepted'),
          invited('Going', 'accepted', 'declined'),
          invited('Not answered', 'needsAction', 'accepted'),
        ],
      }),
    );
    const events = await client.events('access-1', new Date(0), new Date());
    expect(events.map((event) => event.title)).toEqual(['Going', 'Not answered']);
  });

  it('leaves out a meeting that began before the day, but keeps a day off that did', async () => {
    const { client } = clientFor(
      () =>
        new Response(
          JSON.stringify({
            items: [
              {
                summary: 'Late call',
                start: { dateTime: '2026-03-18T23:30:00Z' },
                end: { dateTime: '2026-03-19T00:30:00Z' },
              },
              { summary: 'Holiday', start: { date: '2026-03-18' }, end: { date: '2026-03-21' } },
            ],
          }),
        ),
    );
    const day = [new Date('2026-03-19T00:00:00Z'), new Date('2026-03-20T00:00:00Z')] as const;
    const events = await client.events('access-1', ...day);
    expect(events.map(({ title }) => title)).toEqual(['Holiday']);
  });

  it('a state from another person or older than ten minutes is refused', () => {
    const key = randomBytes(32);
    const now = new Date('2026-03-19T09:00:00Z');
    const state = signState({ workspaceId: 'w-1', personId: 'p-1' }, key, now);
    expect(readState(state, key, now)).toEqual({ workspaceId: 'w-1', personId: 'p-1' });
    const [payload, mac] = state.split('.');
    const forged = Buffer.from(
      Buffer.from(payload ?? '', 'base64url')
        .toString()
        .replace('p-1', 'p-2'),
    ).toString('base64url');
    expect(readState(`${forged}.${mac}`, key, now)).toBeNull();
    expect(readState(state, key, new Date(now.getTime() + 10 * 60_000 + 1000))).toBeNull();
    expect(readState(state, randomBytes(32), now)).toBeNull();
  });

  it('no error carries a token or a response body', async () => {
    const { client } = clientFor(() => new Response('secret body r-1', { status: 500 }));
    const error = await client.accessToken('r-1').catch((caught: unknown) => caught);
    expect(String((error as Error).message)).not.toMatch(/r-1|secret body/);
  });
});
