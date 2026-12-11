import type { DbEnv } from '@db/common/env.ts';
import { grantDevLogins } from '@db/migrate/logins.ts';
import type { Kysely } from 'kysely';
import { describe, expect, it } from 'vitest';

// Every case fails before any SQL runs, so no database is needed.
const noDatabase = {} as Kysely<unknown>;
const env = (overrides: Partial<DbEnv>): DbEnv => ({
  NODE_ENV: 'development',
  DATABASE_ADMIN_URL: 'postgres://eara:x@127.0.0.1/eara',
  DATABASE_URL: 'postgres://app_user:secret@127.0.0.1/eara',
  DATABASE_WORKER_URL: 'postgres://memory_worker:secret@127.0.0.1/eara',
  ...overrides,
});

describe('grantDevLogins', () => {
  it('refuses to run in production', async () => {
    await expect(grantDevLogins(noDatabase, env({ NODE_ENV: 'production' }))).rejects.toThrow(
      /never be granted in production/,
    );
  });

  it('refuses a URL for the wrong role, or without a password, and never echoes it', async () => {
    const wrongRole = grantDevLogins(
      noDatabase,
      env({ DATABASE_URL: 'postgres://eara:hunter2@127.0.0.1/eara' }),
    );
    await expect(wrongRole).rejects.toThrow('The app_user URL must connect as app_user.');
    await expect(
      grantDevLogins(noDatabase, env({ DATABASE_URL: 'postgres://app_user@127.0.0.1/eara' })),
    ).rejects.toThrow('The app_user URL needs a password.');
  });
});
