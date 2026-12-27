import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { readApiEnv } from '@api/config/env.ts';
import { readWorkerEnv } from '@worker/config/env.ts';
import { describe, expect, it } from 'vitest';

const base = {
  APP_URL: 'https://app.eara.test',
  DATABASE_URL: 'postgres://app@localhost/eara',
  DATABASE_WORKER_URL: 'postgres://worker@localhost/eara',
  AUTH_JWKS_URL: 'https://auth.example.test/.well-known/jwks.json',
  AUTH_ISSUER: 'https://auth.example.test',
  AUTH_AUDIENCE: 'eara-api',
};
const telegram = {
  TELEGRAM_BOT_USERNAME: 'EaraBot',
  TELEGRAM_WEBHOOK_SECRET: 'a-webhook-secret-16',
  CHANNEL_LINK_SECRET: 'a-link-secret-of-at-least-32-chars!!',
};

describe('readApiEnv channels', () => {
  it('starts with no channel, or with one fully set', () => {
    expect(readApiEnv(base).TELEGRAM_BOT_USERNAME).toBeUndefined();
    expect(readApiEnv({ ...base, ...telegram }).TELEGRAM_BOT_USERNAME).toBe('EaraBot');
  });

  it('treats empty values as not set, as .env.example leaves them', () => {
    expect(
      readApiEnv({ ...base, TELEGRAM_BOT_USERNAME: '', EMAIL_ADDRESS: '' }).EMAIL_ADDRESS,
    ).toBeUndefined();
  });

  it('names what is missing from a half-set channel, never the values', () => {
    const attempt = () => readApiEnv({ ...base, TELEGRAM_WEBHOOK_SECRET: 'a-webhook-secret-16' });
    expect(attempt).toThrow('Missing or invalid env: TELEGRAM_BOT_USERNAME, CHANNEL_LINK_SECRET');
    expect(attempt).not.toThrow(/a-webhook-secret/);
  });
});

describe('.env.example', () => {
  it('starts the API and the worker with no channel set up', () => {
    const file = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8');
    const copied = parseEnv(file.replaceAll('<your-app>', 'demo'));
    expect(readApiEnv(copied).TELEGRAM_BOT_USERNAME).toBeUndefined();
    expect(readWorkerEnv(copied).TELEGRAM_BOT_TOKEN).toBeUndefined();
  });
});
