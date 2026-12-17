import { createApp } from '@api/app.ts';
import { createDatabase, pingDatabase } from '@eara/storage';
import { testAuth } from '@support/mocks/auth.ts';
import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

const { DATABASE_URL } = z.object({ DATABASE_URL: z.url() }).parse(process.env);

describe('GET /health against Postgres', () => {
  const db = createDatabase(DATABASE_URL, { maxConnections: 1 });
  afterAll(() => db.destroy());

  it('reaches the database as app_user', async () => {
    const app = createApp({
      pingDatabase: () => pingDatabase(db),
      auth: testAuth(),
      write: null,
      read: null,
      agent: null,
      assistants: null,
      channels: null,
      meetings: null,
      onboarding: null,
      calendar: null,
    });
    const response = await app.request('/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, db: true });
  });

  it('reports the database down when it cannot connect', async () => {
    const unreachable = createDatabase('postgres://app_user:wrong@127.0.0.1:1/eara', {
      maxConnections: 1,
    });
    const app = createApp({
      pingDatabase: () => pingDatabase(unreachable),
      auth: testAuth(),
      write: null,
      read: null,
      agent: null,
      assistants: null,
      channels: null,
      meetings: null,
      onboarding: null,
      calendar: null,
    });
    const response = await app.request('/health');
    expect(response.status).toBe(503);
    await unreachable.destroy();
  });
});
