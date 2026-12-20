import { randomBytes } from 'node:crypto';
import { createGoogleClient } from '@channels/google/client.ts';
import { readState, signState } from '@channels/google/state.ts';
import { describe, expect, it } from 'vitest';

// Google sign-in (read-only calendar) and the calendar itself, at fetch.

const SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';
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
  it('the sign-in URL asks for read-only calendar access offline', () => {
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
    });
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
      },
    ]);
    const url = new URL(calls[0]?.url ?? '');
    expect(url.pathname).toBe('/calendar/v3/calendars/primary/events');
    expect(url.searchParams.get('singleEvents')).toBe('true');
    expect(new Headers(calls[0]?.init.headers).get('authorization')).toBe('Bearer access-1');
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
