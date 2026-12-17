import { handleError } from '@api/common/errors/handler.ts';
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
});
