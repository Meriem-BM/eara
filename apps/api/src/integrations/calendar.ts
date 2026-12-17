import { hkdfSync } from 'node:crypto';
import { createGoogleClient } from '@eara/channels';
import { createPgCalendarAccounts, type Database } from '@eara/storage';
import type { ApiEnv } from '../config/env.ts';

/** Members' Google Calendars; null until the OAuth client and the sealing key are set. */
export function connectCalendar(env: ApiEnv, db: Database) {
  const {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    GOOGLE_REDIRECT_URL: redirectUrl,
    CALENDAR_TOKEN_KEY: tokenKey,
  } = env;
  if (!clientId || !clientSecret || !redirectUrl || !tokenKey) return null;
  const key = Buffer.from(tokenKey, 'base64');
  return {
    accounts: createPgCalendarAccounts(db, key),
    google: createGoogleClient({ clientId, clientSecret, redirectUrl, fetch }),
    // Its own key, derived: a sign-in state is never a sealed token, or the reverse.
    stateKey: Buffer.from(hkdfSync('sha256', key, '', 'eara google sign-in state', 32)),
  };
}
