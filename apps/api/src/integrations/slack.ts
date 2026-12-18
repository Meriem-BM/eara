import { hkdfSync } from 'node:crypto';
import { createSlackSignIn } from '@eara/channels';
import { createPgSlackInstalls, type Database } from '@eara/storage';
import type { ApiEnv } from '../config/env.ts';

/** The company's Slack; null until the Slack app's settings and the sealing key are set. */
export function connectSlack(env: ApiEnv, db: Database) {
  const {
    SLACK_CLIENT_ID: clientId,
    SLACK_CLIENT_SECRET: clientSecret,
    SLACK_SIGNING_SECRET: signingSecret,
    SLACK_REDIRECT_URL: redirectUrl,
    SLACK_TOKEN_KEY: tokenKey,
  } = env;
  if (!clientId || !clientSecret || !signingSecret || !redirectUrl || !tokenKey) return null;
  const key = Buffer.from(tokenKey, 'base64');
  return {
    installs: createPgSlackInstalls(db, key),
    signIn: createSlackSignIn({ clientId, clientSecret, redirectUrl, fetch }),
    signingSecret,
    // Its own key, derived: an install's state is never a sealed token, or the reverse.
    stateKey: Buffer.from(hkdfSync('sha256', key, '', 'eara slack install state', 32)),
  };
}
