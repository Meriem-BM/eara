import type { MemoryReader, MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { type AuthDeps, requireScope } from './auth/scope.ts';
import { handleError } from './common/errors.ts';
import { type ChannelDeps, channelLinks, channelWebhooks } from './routes/channels.ts';
import { type HealthDeps, healthRoutes } from './routes/health.ts';
import { type MeetingDeps, meetingRoutes, meetingWebhook } from './routes/meetings.ts';
import { readRoutes } from './routes/read.ts';
import { writeRoutes } from './routes/write.ts';

export interface AppDeps extends HealthDeps {
  auth: AuthDeps;
  /** Null in tests that don't exercise them: those routes are then not mounted. */
  write: MemoryWriter | null;
  read: MemoryReader | null;
  /** Email and Telegram, when configured; they need both sides of memory. */
  channels: ChannelDeps | null;
  /** Recall meetings and the voice worker, when configured. */
  meetings: MeetingDeps | null;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.onError(handleError);
  app.route('/', healthRoutes(deps));
  if (deps.channels !== null && deps.write !== null && deps.read !== null) {
    app.route('/', channelWebhooks(deps.channels, deps.write, deps.read));
  }
  if (deps.meetings !== null && deps.write !== null) {
    app.route('/', meetingWebhook(deps.meetings, deps.write));
  }
  if (deps.write !== null || deps.read !== null) {
    const scoped = new Hono().use(requireScope(deps.auth));
    if (deps.write !== null) scoped.route('/', writeRoutes(deps.write));
    if (deps.read !== null) scoped.route('/', readRoutes(deps.read));
    if (deps.channels !== null && deps.write !== null) {
      scoped.route('/', channelLinks(deps.channels, deps.write));
    }
    if (deps.meetings !== null) scoped.route('/', meetingRoutes(deps.meetings));
    app.route('/', scoped);
  }
  return app;
}
