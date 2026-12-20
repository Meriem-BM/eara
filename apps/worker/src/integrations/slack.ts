import { createSlackApi, type SlackApi } from '@eara/channels';
import type { SlackDirectory } from '@eara/core';
import { createPgSlackDirectory, type Database } from '@eara/storage';
import type { WorkerEnv } from '../config/env.ts';

/** Companies' Slacks; null until the key that opens their tokens is set. */
export function connectSlack(
  { SLACK_TOKEN_KEY: tokenKey }: WorkerEnv,
  db: Database,
): { api: SlackApi; installs: SlackDirectory } | null {
  if (!tokenKey) return null;
  return {
    api: createSlackApi({ fetch }),
    installs: createPgSlackDirectory(db, Buffer.from(tokenKey, 'base64')),
  };
}
