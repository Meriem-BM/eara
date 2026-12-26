import { createHash } from 'node:crypto';
import { createGithubSignIn } from '@eara/integrations';
import { describe, expect, it } from 'vitest';

// Signing in to the GitHub App, at fetch.

const NOW = new Date('2026-12-08T10:00:00Z');
const GRANTED = { access_token: 'ghu_1', expires_in: 28_800, refresh_token: 'ghr_1' };

function github(...answers: { status?: number; body?: unknown }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const signIn = createGithubSignIn({
    clientId: 'app-id',
    clientSecret: 'app-secret',
    redirectUrl: 'https://web.test/github/callback',
    clock: { now: () => NOW },
    sleep: async () => {},
    fetch: async (url, init) => {
      calls.push({ url, init });
      const { status = 200, body } = answers[calls.length - 1] ?? {};
      return new Response(status === 204 ? null : JSON.stringify(body), { status });
    },
  });
  return { signIn, calls };
}

describe('the GitHub sign-in', () => {
  it('sends the hash of the secret first, and the secret itself with the code', async () => {
    const { signIn, calls } = github({ body: GRANTED }, { body: { login: 'sara-dev' } });

    const url = new URL(signIn.authUrl('state-1', 'verifier-1'));
    expect(url.href).not.toContain('verifier-1');
    expect(url.searchParams.get('code_challenge')).toBe(
      createHash('sha256').update('verifier-1').digest('base64url'),
    );

    expect(await signIn.exchange('code-1', 'verifier-1')).toEqual({
      account: 'sara-dev',
      accessToken: 'ghu_1',
      refreshToken: 'ghr_1',
      expiresAt: new Date('2026-12-08T18:00:00Z'),
    });
    expect(String(calls[0]?.init.body)).toContain('code_verifier=verifier-1');
  });

  it('gives null for a refresh token GitHub refuses, even with a 200', async () => {
    expect(await github({ body: { error: 'bad_refresh_token' } }).signIn.renew('old')).toBeNull();
  });

  it('never ends a connection for our own mistake or GitHub being down', async () => {
    const wrongSecret = github({ body: { error: 'incorrect_client_credentials' } });
    await expect(wrongSecret.signIn.renew('r')).rejects.toMatchObject({
      code: 'channel_unavailable',
    });
    const down = github({ status: 503, body: {} });
    await expect(down.signIn.renew('r')).rejects.toMatchObject({ code: 'unavailable' });
    // A refresh token works once, so it is never sent twice.
    expect(down.calls).toHaveLength(1);
  });
});
