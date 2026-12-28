import { SignInStart } from '@eara/core';
import {
  type Api,
  admin,
  app,
  closeDatabases,
  headers,
  people,
  seedWorkspace,
} from '@support/harnesses/api.ts';
import { github } from '@support/mocks/services/github.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// Connecting a member's GitHub: API → GitHub (faked at the sign-in) → Postgres.

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  github.revoked.length = 0;
  api = app();
});
afterAll(closeDatabases);

const call = async (method: string, path: string, personId: string, body?: unknown) =>
  api.request(path, {
    method,
    headers: await headers(personId),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** What GitHub would send back, and the secret its first link was made with. */
async function startAs(personId: string) {
  const { url } = SignInStart.parse(await (await call('POST', '/github/start', personId)).json());
  const { searchParams } = new URL(url);
  return { state: searchParams.get('state') ?? '', verifier: searchParams.get('verifier') };
}

const statusFor = async (personId: string) =>
  (await (await call('GET', '/github', personId)).json()).github;

describe('GitHub', () => {
  it('connects for that member only, and disconnecting takes the access back', async () => {
    const { state, verifier } = await startAs(people.sara);
    const connected = await call('POST', '/github/connect', people.sara, { code: 'sara', state });
    expect(connected.status).toBe(200);

    expect(await statusFor(people.sara)).toEqual({ account: 'sara-account', status: 'active' });
    expect(await statusFor(people.lina)).toBeNull();

    expect((await call('DELETE', '/github', people.sara)).status).toBe(204);
    expect(await statusFor(people.sara)).toBeNull();
    // The same secret as in the first link, though it was never stored.
    expect(github.revoked).toEqual([`access-${verifier}`]);
  });

  it("can't be finished by someone who didn't start it", async () => {
    const { state } = await startAs(people.lina);
    const stolen = await call('POST', '/github/connect', people.sara, { code: 'x', state });
    expect(stolen.status).toBe(403);
    expect(await admin.selectFrom('tool_connections').select('id').execute()).toEqual([]);
  });
});
