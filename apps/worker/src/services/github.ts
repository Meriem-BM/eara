import type { Clock } from '@eara/core';
import { createGithubSignIn } from '@eara/integrations';
import { createPgToolConnections, type Database } from '@eara/storage';
import type { WorkerEnv } from '../config/env.ts';

/** Members' GitHub. Null until the GitHub App and the sealing key are set. */
export function connectGithub(env: WorkerEnv, db: Database, clock: Clock) {
  const {
    GITHUB_CLIENT_ID: clientId,
    GITHUB_CLIENT_SECRET: clientSecret,
    GITHUB_REDIRECT_URL: redirectUrl,
    GITHUB_TOKEN_KEY: tokenKey,
  } = env;
  if (!clientId || !clientSecret || !redirectUrl || !tokenKey) return null;
  return {
    connections: createPgToolConnections(db, Buffer.from(tokenKey, 'base64'), 'github'),
    signIn: createGithubSignIn({ clientId, clientSecret, redirectUrl, fetch, clock }),
    clock,
    fetch,
  };
}
