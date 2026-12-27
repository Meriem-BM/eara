import { createGoogleClient } from '@eara/integrations';
import { createPgCalendarAccounts, type Database } from '@eara/storage';
import { stateKeyFrom } from '../common/utils/connect-state.ts';
import type { ApiEnv } from '../config/env.ts';

/** Members' Google Calendars. Null until the OAuth client and the sealing key are set. */
export function connectCalendar(env: ApiEnv, db: Database) {
  const {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    CALENDAR_TOKEN_KEY: tokenKey,
  } = env;
  if (!clientId || !clientSecret || !tokenKey) return null;
  const key = Buffer.from(tokenKey, 'base64');
  return {
    accounts: createPgCalendarAccounts(db, key),
    google: createGoogleClient({
      clientId,
      clientSecret,
      redirectUrl: new URL('/calendar/google/callback', env.APP_URL).href,
      fetch,
    }),
    stateKey: stateKeyFrom(key, 'eara google sign-in state'),
  };
}
