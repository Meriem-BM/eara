import { createRegistration, createWebInterview } from '@eara/channels';
import { EaraError } from '@eara/core';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppDeps } from '../common/types/app.ts';
import { requireScope } from '../middlewares/scope.ts';
import { requireUser } from '../middlewares/user.ts';
import { channelLinks } from './channels/links.ts';
import { channelSetupRoutes } from './channels/setup.ts';
import { slackRoutes } from './channels/slack.ts';
import { healthRoutes } from './health.ts';
import { calendarRoutes } from './meetings/calendar.ts';
import { meetingRoutes } from './meetings/join.ts';
import { askRoutes } from './memory/ask.ts';
import { recordRoutes } from './memory/records.ts';
import { threadRoutes } from './memory/threads.ts';
import { channelWebhooks } from './webhooks/channels.ts';
import { meetingWebhook } from './webhooks/recall.ts';
import { slackWebhook } from './webhooks/slack.ts';
import { assistantRoutes } from './workspace/assistant.ts';
import { interviewRoutes } from './workspace/interview.ts';
import { inviteRoutes } from './workspace/invite.ts';
import { registrationRoutes } from './workspace/registration.ts';
import { teamRoutes } from './workspace/team.ts';

/** Webhooks are public: a body this large is turned away before it is read. */
const WEBHOOK_MAX_BYTES = 1024 * 1024;

const webhookLimit = bodyLimit({
  maxSize: WEBHOOK_MAX_BYTES,
  onError: () => {
    throw new EaraError('invalid_input', 'The request body is too large');
  },
});

export function mountPublicRoutes(app: Hono, deps: AppDeps) {
  const { channels, write, assistants, meetings, slack } = deps;
  app.use('/channels/*', webhookLimit);
  app.use('/meetings/recall/*', webhookLimit);
  app.route('/', healthRoutes(deps));
  if (channels) app.route('/', channelWebhooks(channels, write, assistants));
  if (meetings) app.route('/', meetingWebhook(meetings));
  if (slack) app.route('/', slackWebhook(slack));
}

// Registration happens before the person has a workspace.
export function mountSignedInRoutes(app: Hono, { onboarding, assistants, write, auth }: AppDeps) {
  const signedIn = requireUser(auth.verifyToken);
  const user = new Hono().use('/workspaces', signedIn).use('/join/*', signedIn);
  const registration = createRegistration({ ...onboarding, assistants, link: write.linkChannel });
  user.route('/', registrationRoutes(registration));
  app.route('/', user);
}

export function mountScopedRoutes(app: Hono, deps: AppDeps) {
  const { write, read, assistants, onboarding, channels, meetings, calendar, slack, auth, agent } =
    deps;
  const interview = createWebInterview({
    ...onboarding,
    assistants,
    member: read.member,
    buffer: write.bufferMessage,
  });
  const scoped = new Hono().use(requireScope(auth));
  scoped.route('/', threadRoutes(write));
  scoped.route('/', askRoutes({ read, agent, assistants }));
  scoped.route('/', recordRoutes(read));
  scoped.route('/', assistantRoutes(assistants, onboarding.emailAddress));
  scoped.route('/', inviteRoutes(onboarding.invites, onboarding.clock));
  scoped.route('/', teamRoutes(onboarding.team));
  scoped.route('/', interviewRoutes(interview));
  scoped.route('/', channelSetupRoutes(deps.missingSettings, assistants));
  if (channels) scoped.route('/', channelLinks(channels));
  if (meetings) scoped.route('/', meetingRoutes(meetings));
  if (calendar) scoped.route('/', calendarRoutes(calendar));
  if (slack) scoped.route('/', slackRoutes(slack));
  app.route('/', scoped);
}
