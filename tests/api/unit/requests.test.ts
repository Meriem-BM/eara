import { createApp } from '@api/app.ts';
import { EaraError, type TranscriptInput } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { signedIn, signToken, strangerKey, testAuth } from '@support/mocks/auth.ts';
import { describe, expect, it } from 'vitest';

// What the API does before memory is reached: sign-in and input checks. Memory
// itself is behind a stub that knows no threads; the routes end to end run
// against Postgres in the integration tests.

const workspaceId = '00000000-0000-4000-8000-0000000000a0';
const sara = '00000000-0000-4000-8000-0000000000a1';
const SARA_EMAIL = 'sara@example.test';

const unreached = async (): Promise<never> => {
  throw new Error('not reached by these tests');
};
const noThreads: MemoryWriter = {
  ingestTranscript: unreached,
  ingestConversation: unreached,
  linkChannel: unreached,
  bufferMessage: unreached,
  drainThread: unreached,
  shareCompanyKnowledge: unreached,
  deleteThread: async () => {
    throw new EaraError('not_found', 'Thread not found');
  },
};

function testApp() {
  return createApp({
    pingDatabase: async () => {},
    auth: testAuth({
      findMember: async (ws, email) =>
        ws === workspaceId && email.toLowerCase() === SARA_EMAIL ? sara : null,
    }),
    write: noThreads,
    read: null,
    agent: null,
    assistants: null,
    channels: null,
    meetings: null,
    onboarding: null,
    calendar: null,
  });
}

const asSara = await signedIn(workspaceId, SARA_EMAIL);
const transcript: TranscriptInput = {
  externalId: 'm1',
  title: 'Weekly',
  startedAt: '2026-11-12T13:00:00Z',
  attendees: [{ name: 'Sara Lindqvist' }],
  turns: [{ speaker: 'Sara Lindqvist', startMs: 0, endMs: 1000, text: 'Secret plan.' }],
};

describe('sign-in', () => {
  const deleteAs = (headers: Record<string, string>) =>
    testApp().request('/threads/x', { method: 'DELETE', headers });
  const withToken = (token: string) => ({
    authorization: `Bearer ${token}`,
    'x-workspace-id': workspaceId,
  });

  it('answers 401 without a bearer token, even with the old scope headers', async () => {
    const response = await deleteAs({ 'x-workspace-id': workspaceId, 'x-person-id': sara });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: 'unauthenticated' } });
  });

  it('answers 401 for a token the provider did not sign, or that is not for us', async () => {
    const statuses = await Promise.all(
      [
        signToken(SARA_EMAIL, {}, strangerKey.privateKey),
        signToken(SARA_EMAIL, { exp: Math.floor(Date.now() / 1000) - 60 }),
        signToken(SARA_EMAIL, { iss: 'https://evil.example.test/' }),
        signToken(SARA_EMAIL, { aud: 'another-app' }),
        signToken(SARA_EMAIL, { email_verified: false }),
        signToken(SARA_EMAIL, { exp: null }),
        Promise.resolve('not-a-jwt'),
      ].map(async (token) => (await deleteAs(withToken(await token))).status),
    );
    expect(statuses).toEqual([401, 401, 401, 401, 401, 401, 401]);
  });

  it('answers 400 without a workspace, and 403 outside the ones the user belongs to', async () => {
    const token = await signToken(SARA_EMAIL);
    const noWorkspace = await deleteAs({ authorization: `Bearer ${token}` });
    const otherWorkspace = await deleteAs({
      authorization: `Bearer ${token}`,
      'x-workspace-id': sara,
    });
    const stranger = await deleteAs(withToken(await signToken('someone@example.test')));
    expect([noWorkspace.status, otherWorkspace.status, stranger.status]).toEqual([400, 403, 403]);
  });

  it('acts as the member the token names', async () => {
    expect((await deleteAs(withToken(await signToken('SARA@example.test')))).status).toBe(404);
  });

  it('leaves /health open', async () => {
    expect((await testApp().request('/health')).status).toBe(200);
  });
});

describe('bad input', () => {
  it('names invalid fields without echoing their content', async () => {
    const response = await testApp().request('/ingest/transcript', {
      method: 'POST',
      headers: asSara,
      body: JSON.stringify({ ...transcript, startedAt: 'Secret plan.', turns: [] }),
    });
    const text = await response.text();
    expect(response.status).toBe(400);
    expect(JSON.parse(text)).toEqual({
      error: { code: 'invalid_input', message: 'invalid fields: startedAt, turns' },
    });
    expect(text).not.toContain('Secret plan.');
  });

  it('rejects a body that is not JSON', async () => {
    const response = await testApp().request('/ingest/transcript', {
      method: 'POST',
      headers: asSara,
      body: '{',
    });
    expect(response.status).toBe(400);
  });
  it('answers 404 for a malformed or unknown id', async () => {
    const app = testApp();
    const malformed = await app.request('/threads/not-a-uuid', {
      method: 'DELETE',
      headers: asSara,
    });
    const unknown = await app.request('/threads/00000000-0000-4000-8000-00000000dead', {
      method: 'DELETE',
      headers: asSara,
    });
    expect([malformed.status, unknown.status]).toEqual([404, 404]);
  });
});
