import type { MemoryReader, MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { type AuthDeps, requireScope } from './auth/scope.ts';
import { handleError } from './common/errors.ts';
import { type HealthDeps, healthRoutes } from './routes/health.ts';
import { readRoutes } from './routes/read.ts';
import { writeRoutes } from './routes/write.ts';

export interface AppDeps extends HealthDeps {
  auth: AuthDeps;
  /** Null in tests that don't exercise them: those routes are then not mounted. */
  write: MemoryWriter | null;
  read: MemoryReader | null;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.onError(handleError);
  app.route('/', healthRoutes(deps));
  if (deps.write !== null || deps.read !== null) {
    const scoped = new Hono().use(requireScope(deps.auth));
    if (deps.write !== null) scoped.route('/', writeRoutes(deps.write));
    if (deps.read !== null) scoped.route('/', readRoutes(deps.read));
    app.route('/', scoped);
  }
  return app;
}
