import { Hono } from 'hono';
import { handleError } from './common/errors/handler.ts';
import type { AppDeps } from './common/types/app.ts';
import {
  limitBody,
  mountPublicRoutes,
  mountScopedRoutes,
  mountSignedInRoutes,
} from './routes/mount.ts';

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.onError(handleError);
  app.use(limitBody);
  mountPublicRoutes(app, deps);
  mountSignedInRoutes(app, deps);
  mountScopedRoutes(app, deps);
  return app;
}
