import type { Agent } from '@eara/agent';
import type {
  AssistantStore,
  Clock,
  ConnectionDirectory,
  Ids,
  InviteStore,
  JobQueue,
  TeamStore,
  WorkspaceDirectory,
} from '@eara/core';
import type { MemoryReader, MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { type AuthDeps, requireScope } from './auth/scope.ts';
import { requireUser } from './auth/user.ts';
import { handleError } from './common/errors.ts';
import { type ChannelDeps, channelLinks } from './routes/channels/channels.ts';
import { type HealthDeps, healthRoutes } from './routes/health.ts';
import { type CalendarDeps, calendarRoutes } from './routes/meetings/calendar.ts';
import { type MeetingDeps, meetingRoutes } from './routes/meetings/meetings.ts';
import { askRoutes } from './routes/memory/ask.ts';
import { recordRoutes } from './routes/memory/records.ts';
import { threadRoutes } from './routes/memory/threads.ts';
import { channelWebhooks } from './routes/webhooks/channels.ts';
import { meetingWebhook } from './routes/webhooks/recall.ts';
import { assistantRoutes } from './routes/workspace/assistant.ts';
import { interviewRoutes } from './routes/workspace/interview.ts';
import { inviteRoutes } from './routes/workspace/invite.ts';
import { teamRoutes } from './routes/workspace/team.ts';
import { workspaceRoutes } from './routes/workspace/workspaces.ts';

export interface AppDeps extends HealthDeps {
  auth: AuthDeps;
  /** Null in tests that don't exercise them: those routes are then not mounted. */
  write: MemoryWriter | null;
  read: MemoryReader | null;
  /** Answers questions when set; null keeps ask's fixed pipeline. */
  agent: Agent | null;
  /** The hired assistant: who the agent speaks as, and GET/PUT /assistant. */
  assistants: AssistantStore | null;
  /** Email and Telegram, when configured; they need both sides of memory. */
  channels: ChannelDeps | null;
  /** Recall meetings and the voice worker, when configured. */
  meetings: MeetingDeps | null;
  /** Sign-up, the invite link, joining and the web interview. */
  onboarding: OnboardingDeps | null;
  /** Members' Google Calendars, when Google is configured. */
  calendar: CalendarDeps | null;
}

export interface OnboardingDeps {
  directory: WorkspaceDirectory;
  invites: InviteStore;
  /** The dashboard's members and channels. */
  team: TeamStore;
  connections: ConnectionDirectory;
  jobs: JobQueue;
  clock: Clock;
  ids: Ids;
}

export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.onError(handleError);
  app.route('/', healthRoutes(deps));
  if (deps.channels !== null && deps.write !== null && deps.assistants !== null) {
    app.route('/', channelWebhooks(deps.channels, deps.write, deps.assistants));
  }
  if (deps.meetings !== null) app.route('/', meetingWebhook(deps.meetings));
  // Before the scoped routes: these need a signed-in person, not a workspace.
  if (deps.onboarding !== null && deps.assistants !== null && deps.write !== null) {
    const signedIn = requireUser(deps.auth.verifyToken);
    const user = new Hono().use('/workspaces', signedIn).use('/join/*', signedIn);
    user.route(
      '/',
      workspaceRoutes({ ...deps.onboarding, assistants: deps.assistants, write: deps.write }),
    );
    app.route('/', user);
  }
  if (deps.write !== null || deps.read !== null || deps.assistants !== null) {
    const scoped = new Hono().use(requireScope(deps.auth));
    if (deps.write !== null) scoped.route('/', threadRoutes(deps.write));
    if (deps.read !== null) {
      scoped.route(
        '/',
        askRoutes({ read: deps.read, agent: deps.agent, assistants: deps.assistants }),
      );
      scoped.route('/', recordRoutes(deps.read));
    }
    if (deps.channels !== null && deps.write !== null) {
      scoped.route('/', channelLinks(deps.channels, deps.write));
    }
    if (deps.assistants !== null) scoped.route('/', assistantRoutes(deps.assistants));
    if (deps.meetings !== null) scoped.route('/', meetingRoutes(deps.meetings));
    if (deps.calendar !== null) scoped.route('/', calendarRoutes(deps.calendar));
    const { onboarding, assistants, read, write } = deps;
    if (onboarding !== null) {
      scoped.route('/', inviteRoutes(onboarding.invites, onboarding.clock));
      scoped.route('/', teamRoutes(onboarding.team));
    }
    if (onboarding !== null && assistants !== null && read !== null && write !== null) {
      scoped.route('/', interviewRoutes({ ...onboarding, assistants, read, write }));
    }
    app.route('/', scoped);
  }
  return app;
}
