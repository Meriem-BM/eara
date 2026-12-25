import { logError } from '@eara/config';
import { Hono } from 'hono';
import type { HealthDeps } from '../common/types/app.ts';

/** GET /health: whether the API is up and reaches its database. */
export function healthRoutes(deps: HealthDeps): Hono {
  return new Hono().get('/health', async (c) => {
    try {
      await deps.pingDatabase();
    } catch (error) {
      // A failed ping is the answer this route exists to give, not an error to rethrow.
      const name = error instanceof Error ? error.name : 'unknown';
      logError('health: db unreachable', { error: name });
      return c.json({ ok: false, db: false }, 503);
    }
    return c.json({ ok: true, db: true });
  });
}
