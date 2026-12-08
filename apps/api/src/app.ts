import { Hono } from 'hono';
import { handleError } from './errors.ts';
import { type HealthDeps, healthRoutes } from './routes/health.ts';

export type AppDeps = HealthDeps;

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.onError(handleError);
  app.route('/', healthRoutes(deps));
  return app;
}
