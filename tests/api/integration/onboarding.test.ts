import { Memberships, WorkspaceCreated } from '@eara/core';
import { said } from '@support/fixtures/conversations.ts';
import {
  type Api,
  admin,
  app,
  channels,
  closeDatabases,
  models,
  seedWorkspace,
  W,
} from '@support/harnesses/api.ts';
import { signToken } from '@support/mocks/auth.ts';
import { mail } from '@support/mocks/services/resend.ts';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

// From sign-up to a teammate who joins: the founder creates the company and hires
// the assistant, answers the interview, shares the invite. The teammate joins and
// sees what the founder told the company.

const emails = ['onb-ada@acme.test', 'onb-bo@acme.test', 'onb-nobody@acme.test'];

async function cleanUp(): Promise<void> {
  const users = admin.selectFrom('users').select('id').where('email', 'in', emails);
  await admin.deleteFrom('workspaces').where('owner_id', 'in', users).execute();
  await admin.deleteFrom('users').where('email', 'in', emails).execute();
}

let api: Api;
beforeEach(async () => {
  await seedWorkspace();
  await cleanUp();
  api = app();
});
afterAll(async () => {
  await cleanUp();
  await closeDatabases();
});

const as = async (email: string, workspaceId?: string) => ({
  authorization: `Bearer ${await signToken(email)}`,
  'content-type': 'application/json',
  ...(workspaceId === undefined ? {} : { 'x-workspace-id': workspaceId }),
});
const call = async (
  method: 'GET' | 'POST',
  path: string,
  email: string,
  options: { workspaceId?: string; body?: unknown } = {},
) =>
  api.request(path, {
    method,
    headers: await as(email, options.workspaceId),
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });

const hire = (name = 'Nova') => ({
  companyName: 'Acme',
  yourName: 'Ada',
  assistant: {
    name,
    role: 'Chief of Staff',
    languages: ['en'],
    timezone: 'Europe/Paris',
    briefingHour: 8,
  },
});

async function signUp(name = 'Nova'): Promise<string> {
  const res = await call('POST', '/workspaces', 'onb-ada@acme.test', { body: hire(name) });
  expect(res.status).toBe(200);
  return WorkspaceCreated.parse(await res.json()).workspaceId;
}

describe('sign-up', () => {
  it('signs up, hires and lists the workspace', async () => {
    const workspaceId = await signUp();
    const list = await call('GET', '/workspaces', 'onb-ada@acme.test');
    expect(await list.json()).toEqual([{ workspaceId, name: 'Acme', role: 'owner' }]);
    const assistant = await call('GET', '/assistant', 'onb-ada@acme.test', { workspaceId });
    expect(await assistant.json()).toMatchObject({
      name: 'Nova',
      role: 'Chief of Staff',
      timezone: 'Europe/Paris',
      briefingHour: 8,
      canEdit: true,
      reportsToName: 'Ada',
      emailAddress: 'eara@mail.eara.test',
    });
  });

  it('signing up again finishes an unfinished setup', async () => {
    // The company was made, then the rest of sign-up failed.
    await sql`SELECT * FROM app_create_company('onb-ada@acme.test', 'Ada', 'Acme')`.execute(admin);
    const [made] = Memberships.parse(
      await (await call('GET', '/workspaces', 'onb-ada@acme.test')).json(),
    );
    const workspaceId = made?.workspaceId ?? '';
    const before = await call('GET', '/assistant', 'onb-ada@acme.test', { workspaceId });
    expect(await before.json()).toMatchObject({ hired: false });

    expect(await signUp('Nova')).toBe(workspaceId);
    const after = await call('GET', '/assistant', 'onb-ada@acme.test', { workspaceId });
    expect(await after.json()).toMatchObject({ hired: true, name: 'Nova', reportsToName: 'Ada' });
    const answered = await call('POST', '/interview/answer', 'onb-ada@acme.test', {
      workspaceId,
      body: { step: 0, text: 'We sell payroll to bakeries.' },
    });
    expect(answered.status).toBe(200);
  });

  it('signing up again leaves a finished setup alone', async () => {
    const first = await signUp('Nova');
    expect(await signUp('Iris')).toBe(first);
    const assistant = await call('GET', '/assistant', 'onb-ada@acme.test', {
      workspaceId: first,
    });
    expect(await assistant.json()).toMatchObject({ name: 'Nova' });
  });

  it('a token without a workspace can reach only the token routes', async () => {
    expect((await call('GET', '/workspaces', 'onb-nobody@acme.test')).status).toBe(200);
    expect(
      (await call('GET', '/assistant', 'onb-nobody@acme.test', { workspaceId: W })).status,
    ).toBe(403);
  });
});

describe('the invite', () => {
  it('a teammate joins by the invite and then sees the interview', async () => {
    const workspaceId = await signUp();
    const reset = await call('POST', '/invite/reset', 'onb-ada@acme.test', { workspaceId });
    const { code } = (await reset.json()) as { code: string };

    models.extracted = [said({ quote: 'We sell payroll to bakeries.', speaker: 'Ada' })];
    const answered = await call('POST', '/interview/answer', 'onb-ada@acme.test', {
      workspaceId,
      body: { step: 0, text: 'We sell payroll to bakeries.' },
    });
    expect(await answered.json()).toMatchObject({ step: 1 });
    const connection = await admin
      .selectFrom('connections')
      .select(['id', 'owner_id'])
      .where('workspace_id', '=', workspaceId)
      .where('channel', '=', 'web')
      .executeTakeFirstOrThrow();
    await channels.drain({
      workspaceId,
      connectionId: connection.id,
      ownerId: connection.owner_id ?? '',
      threadExternalId: `interview:${workspaceId}`,
    });

    const joined = await call('POST', `/join/${code}`, 'onb-bo@acme.test', {
      body: { yourName: 'Bo' },
    });
    expect(joined.status).toBe(200);
    expect(WorkspaceCreated.parse(await joined.json()).workspaceId).toBe(workspaceId);
    await channels.settle();

    const records = await call('GET', '/records', 'onb-bo@acme.test', { workspaceId });
    expect(JSON.stringify(await records.json())).toContain('We sell payroll to bakeries.');
  });

  it('a member cannot see or reset the invite', async () => {
    const workspaceId = await signUp();
    const reset = await call('POST', '/invite/reset', 'onb-ada@acme.test', { workspaceId });
    const { code } = (await reset.json()) as { code: string };
    await call('POST', `/join/${code}`, 'onb-bo@acme.test', { body: { yourName: 'Bo' } });
    expect((await call('GET', '/invite', 'onb-bo@acme.test', { workspaceId })).status).toBe(403);
    expect((await call('POST', '/invite/reset', 'onb-bo@acme.test', { workspaceId })).status).toBe(
      403,
    );
    const invite = await call('GET', '/invite', 'onb-ada@acme.test', { workspaceId });
    expect(await invite.json()).toMatchObject({ code });
  });

  it('the owner has Eara email a teammate their link, once a day', async () => {
    const workspaceId = await signUp();
    const invite = (from: string) =>
      call('POST', '/invite/email', from, { workspaceId, body: { email: 'Onb-Bo@acme.test' } });
    expect((await invite('onb-ada@acme.test')).status).toBe(202);
    expect((await invite('onb-ada@acme.test')).status).toBe(202);
    await channels.settle();

    expect(mail.outbox).toHaveLength(1);
    const link = await call('GET', '/invite', 'onb-ada@acme.test', { workspaceId });
    const { code } = (await link.json()) as { code: string };
    expect(mail.outbox[0]).toMatchObject({
      to: ['onb-bo@acme.test'],
      subject: 'Ada invited you to Acme on Eara',
      text: expect.stringContaining(
        `https://clerk.test/onb-bo@acme.test?next=${encodeURIComponent(`https://app.eara.test/join/${code}`)}`,
      ),
    });

    // The link they got no longer works, so they need the new one.
    await call('POST', '/invite/reset', 'onb-ada@acme.test', { workspaceId });
    await invite('onb-ada@acme.test');
    await channels.settle();
    expect(mail.outbox).toHaveLength(2);
    const reset = await call('GET', '/invite', 'onb-ada@acme.test', { workspaceId });
    const { code: newCode } = (await reset.json()) as { code: string };

    await call('POST', `/join/${newCode}`, 'onb-bo@acme.test', { body: { yourName: 'Bo' } });
    expect((await invite('onb-bo@acme.test')).status).toBe(403);
  });

  it('someone with only the link gets a way in by email, while the link works', async () => {
    const workspaceId = await signUp();
    const reset = await call('POST', '/invite/reset', 'onb-ada@acme.test', { workspaceId });
    const { code } = (await reset.json()) as { code: string };
    const ask = (link: string, email: string) =>
      api.request(`/join/${link}/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email }),
      });

    expect((await ask(code, 'Onb-Bo@acme.test')).status).toBe(202);
    await channels.settle();
    expect(mail.outbox).toHaveLength(1);
    expect(mail.outbox[0]).toMatchObject({
      to: ['onb-bo@acme.test'],
      subject: 'Ada invited you to Acme on Eara',
      text: expect.stringContaining('https://clerk.test/onb-bo@acme.test'),
    });

    expect((await ask('not-a-real-code', 'onb-bo@acme.test')).status).toBe(404);
    await call('POST', '/invite/reset', 'onb-ada@acme.test', { workspaceId });
    expect((await ask(code, 'onb-bo@acme.test')).status).toBe(404);
  });

  it('a link that got out can only send so many emails a day', async () => {
    const workspaceId = await signUp();
    const reset = await call('POST', '/invite/reset', 'onb-ada@acme.test', { workspaceId });
    const { code } = (await reset.json()) as { code: string };
    const ask = async (n: number) => {
      const res = await api.request(`/join/${code}/email`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: `onb-${n}@acme.test` }),
      });
      return res.status;
    };

    for (let n = 0; n < 50; n++) expect(await ask(n)).toBe(202);
    expect(await ask(50)).toBe(429);
  });

  it('an unknown code joins nobody', async () => {
    const res = await call('POST', '/join/not-a-real-code', 'onb-bo@acme.test', {
      body: { yourName: 'Bo' },
    });
    expect(res.status).toBe(404);
  });
});
