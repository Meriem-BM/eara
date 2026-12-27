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
import { githubRoutes } from './integrations/github.ts';
import { calendarRoutes } from './integrations/google-calendar.ts';
import { meetingRoutes } from './meetings/join.ts';
import { askRoutes } from './memory/ask.ts';
import { conversationRoutes } from './memory/conversations.ts';
import { recordRoutes } from './memory/records.ts';
import { threadRoutes } from './memory/threads.ts';
import { meetingWebhook } from './webhooks/recall.ts';
import { assistantMailWebhook } from './webhooks/resend.ts';
import { slackWebhook } from './webhooks/slack.ts';
import { telegramWebhook } from './webhooks/telegram.ts';
import { assistantRoutes } from './workspace/assistant.ts';
import { interviewRoutes } from './workspace/interview.ts';
import { inviteRoutes, joinByEmailRoute } from './workspace/invite.ts';
import { registrationRoutes } from './workspace/registration.ts';
import { teamRoutes } from './workspace/team.ts';

/** A body this large is turned away before it is read. */
const MAX_BODY_BYTES = 1024 * 1024;

export const limitBody = bodyLimit({
  maxSize: MAX_BODY_BYTES,
  onError: () => {
    throw new EaraError('invalid_input', 'The request body is too large');
  },
});

/**
 * No sign-in: the health check, asking for a way in with a team's link, and webhooks, which
 * each check who sent them.
 */
export function mountPublicRoutes(app: Hono, deps: AppDeps) {
  const { channels, write, assistants, meetings, slack, onboarding } = deps;
  app.route('/', healthRoutes(deps));
  app.route('/', joinByEmailRoute(onboarding));
  if (channels?.telegram) {
    app.route('/', telegramWebhook(channels.telegram, channels, write, assistants));
  }
  if (channels?.resend) app.route('/', assistantMailWebhook(channels.resend, channels));
  if (meetings) app.route('/', meetingWebhook(meetings));
  if (slack) app.route('/', slackWebhook(slack));
}

/** Signed in, but not in a workspace yet: signing up and joining. */
export function mountSignedInRoutes(app: Hono, { onboarding, assistants, write, auth }: AppDeps) {
  const signedIn = requireUser(auth.verifyToken);
  const user = new Hono().use('/workspaces', signedIn).use('/join/*', signedIn);
  const registration = createRegistration({ ...onboarding, assistants, link: write.linkChannel });
  user.route('/', registrationRoutes(registration));
  app.route('/', user);
}

/** For a member of the workspace the request names. */
export function mountScopedRoutes(app: Hono, deps: AppDeps) {
  const {
    write,
    read,
    assistants,
    onboarding,
    channels,
    meetings,
    calendar,
    github,
    slack,
    auth,
    agent,
  } = deps;
  const interview = createWebInterview({
    ...onboarding,
    assistants,
    member: read.member,
    buffer: write.bufferMessage,
    sent: write.sentMessages,
    replace: write.replaceMessages,
  });
  const scoped = new Hono().use(requireScope(auth));
  scoped.route('/', threadRoutes(write));
  scoped.route('/', askRoutes({ agent, assistants }));
  scoped.route('/', conversationRoutes(deps));
  scoped.route('/', recordRoutes(read));
  scoped.route('/', assistantRoutes(assistants, onboarding.emailAddress));
  scoped.route('/', inviteRoutes(onboarding));
  scoped.route('/', teamRoutes(onboarding.team));
  scoped.route('/', interviewRoutes(interview));
  scoped.route('/', channelSetupRoutes(deps.offeredChannels));
  if (channels) scoped.route('/', channelLinks(channels));
  if (meetings) scoped.route('/', meetingRoutes(meetings));
  if (calendar) scoped.route('/', calendarRoutes(calendar));
  if (github) scoped.route('/', githubRoutes(github));
  if (slack) scoped.route('/', slackRoutes(slack));
  app.route('/', scoped);
}
