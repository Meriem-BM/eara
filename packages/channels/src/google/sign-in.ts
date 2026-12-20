import { EaraError } from '@eara/core';
import { z } from 'zod';
import type { GoogleClient, GoogleClientOptions } from '../common/types/google.ts';
import { jsonOf } from '../common/utils/http.ts';
import { askGoogle, unavailable } from './api.ts';

// OAuth, offline: a refresh token that outlives the sign-in.

/** Events, read and added: the narrowest scope that lists a day and books a meeting. */
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
/** What connections made before booking was possible granted. */
const READ_ONLY_SCOPE = 'https://www.googleapis.com/auth/calendar.events.readonly';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';

const Tokens = z.object({
  refresh_token: z.string().min(1),
  id_token: z.string().min(1),
  scope: z.string(),
});
const Access = z.object({ access_token: z.string().min(1) });
const Refusal = z.object({ error: z.string() });
const IdClaims = z.object({ email: z.string().min(3) });

export function googleSignIn(
  options: GoogleClientOptions,
): Pick<GoogleClient, 'authUrl' | 'exchange' | 'accessToken' | 'revoke'> {
  const { clientId, clientSecret, redirectUrl } = options;
  const post = (url: string, fields: Record<string, string>) =>
    askGoogle(options, url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
    });

  return {
    authUrl: (state) => {
      const query = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUrl,
        response_type: 'code',
        scope: ['openid', 'email', CALENDAR_SCOPE].join(' '),
        access_type: 'offline',
        prompt: 'consent',
        state,
      });
      return `${AUTH_URL}?${query}`;
    },
    exchange: async (code) => {
      const response = await post(TOKEN_URL, {
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUrl,
        grant_type: 'authorization_code',
      });
      if (!response.ok) throw new EaraError('invalid_input', 'Google refused the sign-in');
      const tokens = Tokens.safeParse(await jsonOf(response));
      if (!tokens.success) throw unavailable();
      // The person can untick calendar access on Google's screen.
      const granted = tokens.data.scope.split(' ');
      const canWrite = granted.includes(CALENDAR_SCOPE);
      if (!canWrite && !granted.includes(READ_ONLY_SCOPE)) {
        throw new EaraError('invalid_input', 'Calendar access was not granted');
      }
      // Straight from Google's token endpoint over TLS: its claims need no signature check.
      const claims = IdClaims.safeParse(claimsOf(tokens.data.id_token));
      if (!claims.success) throw unavailable();
      return {
        refreshToken: tokens.data.refresh_token,
        email: claims.data.email.toLowerCase(),
        canWrite,
      };
    },
    accessToken: async (refreshToken) => {
      const response = await post(TOKEN_URL, {
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
      });
      const body = await jsonOf(response);
      if (!response.ok && Refusal.safeParse(body).data?.error === 'invalid_grant') {
        throw new EaraError('forbidden', 'Calendar access was revoked');
      }
      const access = Access.safeParse(body);
      if (!response.ok || !access.success) throw unavailable();
      return access.data.access_token;
    },
    revoke: async (refreshToken) => {
      const response = await post(REVOKE_URL, { token: refreshToken });
      // 400: already revoked or expired, which is what was wanted.
      if (!response.ok && response.status !== 400) throw unavailable();
    },
  };
}

/** An ID token's claims, or null when it isn't one (never an error quoting it). */
function claimsOf(idToken: string): unknown {
  try {
    return JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}
