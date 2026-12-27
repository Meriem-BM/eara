import { createSlackSignIn } from '@eara/channels';
import { createPgSlackInstalls, type Database } from '@eara/storage';
import { stateKeyFrom } from '../common/utils/connect-state.ts';
import type { ApiEnv } from '../config/env.ts';

/** The company's Slack. Null until the Slack app's settings and the sealing key are set. */
export function connectSlack(env: ApiEnv, db: Database) {
  const {
    SLACK_CLIENT_ID: clientId,
    SLACK_CLIENT_SECRET: clientSecret,
    SLACK_SIGNING_SECRET: signingSecret,
    SLACK_TOKEN_KEY: tokenKey,
  } = env;
  if (!clientId || !clientSecret || !signingSecret || !tokenKey) return null;
  const key = Buffer.from(tokenKey, 'base64');
  return {
    installs: createPgSlackInstalls(db, key),
    signIn: createSlackSignIn({
      clientId,
      clientSecret,
      redirectUrl: new URL('/slack/callback', env.APP_URL).href,
      fetch,
    }),
    signingSecret,
    stateKey: stateKeyFrom(key, 'eara slack install state'),
  };
}
