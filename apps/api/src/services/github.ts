import type { Clock } from '@eara/core';
import { createGithubSignIn } from '@eara/integrations';
import { createPgToolConnections, type Database } from '@eara/storage';
import { stateKeyFrom } from '../common/utils/connect-state.ts';
import type { ApiEnv } from '../config/env.ts';

/** Members' GitHub. Null until the GitHub App and the sealing key are set. */
export function connectGithub(env: ApiEnv, db: Database, clock: Clock) {
  const {
    GITHUB_APP_NAME: appName,
    GITHUB_CLIENT_ID: clientId,
    GITHUB_CLIENT_SECRET: clientSecret,
    GITHUB_TOKEN_KEY: tokenKey,
  } = env;
  if (!appName || !clientId || !clientSecret || !tokenKey) return null;
  const key = Buffer.from(tokenKey, 'base64');
  return {
    connections: createPgToolConnections(db, key, 'github'),
    signIn: createGithubSignIn({
      clientId,
      clientSecret,
      redirectUrl: new URL('/github/callback', env.APP_URL).href,
      fetch,
      clock,
    }),
    stateKey: stateKeyFrom(key, 'eara github sign-in state'),
    repositoriesUrl: `https://github.com/apps/${appName}/installations/new`,
    clock,
    fetch,
  };
}
