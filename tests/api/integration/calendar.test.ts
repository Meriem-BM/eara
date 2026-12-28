import { signState } from '@eara/connect';
import { SignInStart } from '@eara/core';
import {
  type Api,
  admin,
  app,
  closeDatabases,
  headers,
  people,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { calendar } from '@support/mocks/services/google.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// Connecting a member's Google Calendar: API → Google (faked at the client) → Postgres.

const NOW = new Date('2026-12-08T10:00:00Z');

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  calendar.reset();
  api = app();
});
afterAll(closeDatabases);

const call = async (method: string, path: string, personId: string, body?: unknown) =>
  api.request(path, {
    method,
    headers: await headers(personId),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** The state Google would send back, from the URL the start route gave. */
async function startAs(personId: string): Promise<string> {
  const response = await call('POST', '/calendar/google/start', personId);
  expect(response.status).toBe(200);
  const { url } = SignInStart.parse(await response.json());
  return new URL(url).searchParams.get('state') ?? '';
}

const accounts = () =>
  admin
    .selectFrom('calendar_accounts')
    .select(['person_id', 'account_email'])
    .where('workspace_id', '=', W)
    .execute();

describe('calendar', () => {
  it('connecting stores the account for that member only', async () => {
    const state = await startAs(people.sara);
    const connected = await call('POST', '/calendar/google/connect', people.sara, {
      code: 'c1',
      state,
    });
    expect(connected.status).toBe(200);
    expect(await connected.json()).toEqual({ email: 'sara@gmail.test' });
    expect(await accounts()).toEqual([
      { person_id: people.sara, account_email: 'sara@gmail.test' },
    ]);
    expect(await (await call('GET', '/calendar', people.sara)).json()).toEqual({
      google: { email: 'sara@gmail.test', status: 'active' },
    });
    expect(await (await call('GET', '/calendar', people.lina)).json()).toEqual({ google: null });
  });

  it('a calendar Eara may only read says so, until it is connected again', async () => {
    const connect = async () => {
      const state = await startAs(people.sara);
      await call('POST', '/calendar/google/connect', people.sara, { code: 'c1', state });
      return (await call('GET', '/calendar', people.sara)).json();
    };
    calendar.canWrite = false;
    expect(await connect()).toMatchObject({ google: { status: 'read_only' } });
    calendar.canWrite = true;
    expect(await connect()).toMatchObject({ google: { status: 'active' } });
  });

  it('a state signed for someone else is refused', async () => {
    const linas = await startAs(people.lina);
    const response = await call('POST', '/calendar/google/connect', people.sara, {
      code: 'c1',
      state: linas,
    });
    expect(response.status).toBe(403);
    const stale = signState(
      { workspaceId: W, personId: people.sara },
      calendar.stateKey,
      new Date(NOW.getTime() - 11 * 60_000),
    );
    const late = await call('POST', '/calendar/google/connect', people.sara, {
      code: 'c1',
      state: stale,
    });
    expect(late.status).toBe(403);
    expect(await accounts()).toEqual([]);
  });

  it('disconnecting removes the connection even if Google cannot revoke', async () => {
    const state = await startAs(people.sara);
    await call('POST', '/calendar/google/connect', people.sara, { code: 'c1', state });
    calendar.revokeFails = true;
    const response = await call('DELETE', '/calendar/google', people.sara);
    expect(response.status).toBe(204);
    expect(await accounts()).toEqual([]);
  });

  it('no calendar routes when Google is not configured', async () => {
    api = app({ calendar: false });
    expect((await call('GET', '/calendar', people.sara)).status).toBe(404);
    expect((await call('POST', '/calendar/google/start', people.sara)).status).toBe(404);
  });
});
