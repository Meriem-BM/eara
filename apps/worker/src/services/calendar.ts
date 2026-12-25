import { createGoogleClient } from '@eara/integrations';
import { createPgCalendarAccounts, type Database } from '@eara/storage';
import type { WorkerEnv } from '../config/env.ts';

/** Members' Google Calendars. Null until the OAuth client and the sealing key are set. */
export function connectCalendar(env: WorkerEnv, db: Database) {
  const {
    GOOGLE_CLIENT_ID: clientId,
    GOOGLE_CLIENT_SECRET: clientSecret,
    GOOGLE_REDIRECT_URL: redirectUrl,
    CALENDAR_TOKEN_KEY: tokenKey,
  } = env;
  if (!clientId || !clientSecret || !redirectUrl || !tokenKey) return null;
  return {
    accounts: createPgCalendarAccounts(db, Buffer.from(tokenKey, 'base64')),
    google: createGoogleClient({ clientId, clientSecret, redirectUrl, fetch }),
  };
}
