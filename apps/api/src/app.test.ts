import { EaraError } from '@eara/core';
import { describe, expect, it } from 'vitest';
import { createApp } from './app.ts';

describe('GET /health', () => {
  it('reports ok when the database answers', async () => {
    const app = createApp({ pingDatabase: async () => {} });
    const response = await app.request('/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, db: true });
  });

  it('returns 503 when the database is unreachable', async () => {
    const app = createApp({
      pingDatabase: async () => {
        throw new Error('connect ECONNREFUSED');
      },
    });
    const response = await app.request('/health');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, db: false });
  });
});

describe('error mapping', () => {
  it('maps a typed error to its status and code, and hides anything else', async () => {
    const app = createApp({ pingDatabase: async () => {} });
    app.get('/typed', () => {
      throw new EaraError('not_found', 'Thread not found');
    });
    app.get('/unexpected', () => {
      throw new Error('secret detail');
    });

    const typed = await app.request('/typed');
    expect(typed.status).toBe(404);
    expect(await typed.json()).toEqual({
      error: { code: 'not_found', message: 'Thread not found' },
    });

    const unexpected = await app.request('/unexpected');
    expect(unexpected.status).toBe(500);
    expect(await unexpected.text()).not.toContain('secret detail');
  });
});
