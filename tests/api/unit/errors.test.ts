import { handleError } from '@api/common/errors/handler.ts';
import { EaraError } from '@eara/core';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The error log names the route, never the path a caller sent: a path can carry a
// secret, such as an invite code.

afterEach(() => vi.restoreAllMocks());

describe('handleError', () => {
  it('logs the route pattern, not the path with its invite code', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = new Hono().onError(handleError);
    app.post('/join/:code', () => {
      throw new Error('database down');
    });
    const response = await app.request('/join/secret-invite-code', { method: 'POST' });
    expect(response.status).toBe(500);
    const line = String(logged.mock.calls[0]?.[0]);
    expect(line).toContain('/join/:code');
    expect(line).not.toContain('secret-invite-code');
  });

  it.each([
    ['unavailable', 503],
    ['channel_unavailable', 502],
  ] as const)(
    'logs an outside service that failed, by its code alone: %s',
    async (code, status) => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      const app = new Hono().onError(handleError);
      app.post('/ask', () => {
        throw new EaraError(code, 'Refused (HTTP 503)');
      });
      const response = await app.request('/ask', { method: 'POST' });
      expect(response.status).toBe(status);
      const line = String(logged.mock.calls[0]?.[0]);
      expect(line).toContain(code);
      expect(line).toContain('/ask');
      expect(line).not.toContain('Refused');
    },
  );
});
