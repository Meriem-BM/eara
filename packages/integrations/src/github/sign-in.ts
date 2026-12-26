import { createHash } from 'node:crypto';
import { type HttpOptions, isFinal, jsonOf, request, send } from '@eara/connect';
import { EaraError, type ToolAccess } from '@eara/core';
import { z } from 'zod';

// Signing a member in to our GitHub App. No error here carries a token, a code or what
// GitHub answered.

const AUTH_URL = 'https://github.com/login/oauth/authorize';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const API = 'https://api.github.com';

/** GitHub refuses with a 200 and an `error`, so what was granted decides. */
const Granted = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
  refresh_token: z.string().min(1),
});
const Refused = z.object({ error: z.string() });
const User = z.object({ login: z.string().min(1) });

export interface GithubSignInOptions extends HttpOptions {
  clientId: string;
  clientSecret: string;
  /** Where GitHub sends the browser back: the web app's callback page. */
  redirectUrl: string;
  now(): Date;
}

export interface GithubSignIn {
  /** The verifier is a secret. GitHub gets its hash now, and the secret with the code. */
  authUrl(state: string, verifier: string): string;
  exchange(code: string, verifier: string): Promise<ToolAccess & { account: string }>;
  /** A new pair for a refresh token, or null when GitHub refuses it. */
  renew(refreshToken: string): Promise<ToolAccess | null>;
  /** Takes back everything the member granted. */
  revoke(accessToken: string): Promise<void>;
}

export function createGithubSignIn(options: GithubSignInOptions): GithubSignIn {
  const { clientId, clientSecret, redirectUrl, now } = options;

  /** Sent once, because a code and a refresh token each work only once. */
  async function tokens(fields: Record<string, string>): Promise<ToolAccess | null> {
    const response = await send(options, TOKEN_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        ...fields,
      }).toString(),
    });
    if (!isFinal(response)) throw unavailable();
    const body = await jsonOf(response);
    const granted = Granted.safeParse(body);
    if (granted.success) {
      const { access_token, expires_in, refresh_token } = granted.data;
      return {
        accessToken: access_token,
        expiresAt: new Date(now().getTime() + expires_in * 1000),
        refreshToken: refresh_token,
      };
    }
    // Only a refused token ends a connection. A wrong client secret is our own mistake.
    const refusal = Refused.safeParse(body).data?.error;
    if (refusal === 'bad_refresh_token' || refusal === 'bad_verification_code') return null;
    throw new EaraError('channel_unavailable', 'GitHub did not accept the request');
  }

  return {
    authUrl: (state, verifier) => {
      const query = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUrl,
        state,
        scope: 'offline_access',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
      });
      return `${AUTH_URL}?${query}`;
    },

    exchange: async (code, verifier) => {
      const access = await tokens({ code, redirect_uri: redirectUrl, code_verifier: verifier });
      if (access === null) throw new EaraError('invalid_input', 'GitHub refused the sign-in');
      const response = await request(options, `${API}/user`, {
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${access.accessToken}`,
        },
      });
      const user = User.safeParse(response === null ? null : await jsonOf(response));
      if (!user.success) throw unavailable();
      return { ...access, account: user.data.login };
    },

    renew: (refreshToken) => tokens({ grant_type: 'refresh_token', refresh_token: refreshToken }),

    revoke: async (accessToken) => {
      const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const response = await request(options, `${API}/applications/${clientId}/grant`, {
        method: 'DELETE',
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Basic ${basic}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ access_token: accessToken }),
      });
      if (!isFinal(response) || !response.ok) throw unavailable();
    },
  };
}

const unavailable = () => new EaraError('unavailable', 'GitHub is unavailable');
