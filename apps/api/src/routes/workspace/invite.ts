import { logInfo } from '@eara/config';
import { EaraError, type Invite, InviteByEmail, type InviteView, type Scope } from '@eara/core';
import { Hono } from 'hono';
import type { OnboardingDeps } from '../../common/types/app.ts';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/request.ts';

type InviteDeps = Pick<OnboardingDeps, 'invites' | 'jobs' | 'clock' | 'emailAddress'>;

/** The most invitations a company's link can send in a day, in case it gets out. */
const EMAILS_PER_DAY = 50;

const view = ({ code, expiresAt }: Invite): InviteView => ({
  code,
  expiresAt: expiresAt.toISOString(),
});

/**
 * Queues each link once a day for each address, so nobody's inbox can be filled. One that failed
 * can be sent again.
 */
async function emailInvite(
  jobs: InviteDeps['jobs'],
  scope: Scope,
  invite: Invite,
  email: string,
  now: Date,
) {
  const { workspaceId } = scope;
  const dedupeKey = `${workspaceId}:${email}:${invite.code}:${now.toISOString().slice(0, 10)}`;
  const payload = { scope, email, ...view(invite) };
  await jobs.enqueue({ kind: 'team_invitation', dedupeKey, workspaceId, payload }, now);
}

/**
 * POST /join/:code/email, with no sign-in: whoever holds the link gets their own way in by
 * email. Sign-up can be closed to everyone else.
 */
export function joinByEmailRoute({ invites, jobs, clock, emailAddress }: InviteDeps): Hono {
  return new Hono().post('/join/:code/email', async (c) => {
    if (emailAddress === null) throw new EaraError('unavailable', 'Email is not set up');
    const { email } = await parseJsonBody(c, InviteByEmail);
    const now = clock.now();
    const opened = await invites.byCode(c.req.param('code'), now);
    if (opened === null) throw new EaraError('not_found', 'No such invite');
    const { scope, invite, emailed } = opened;
    if (emailed >= EMAILS_PER_DAY) {
      throw new EaraError('limit_reached', 'Too many invitations today');
    }
    await emailInvite(jobs, scope, invite, email, now);
    return c.body(null, 202);
  });
}

/**
 * GET /invite and POST /invite/reset: the workspace's invite link, for its owner only.
 * POST /invite/email has Eara send that link to someone.
 */
export function inviteRoutes({ invites, jobs, clock, emailAddress }: InviteDeps): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .get('/invite', async (c) => {
      const invite = await invites.current(c.get('scope'), clock.now());
      if (invite === null) throw new EaraError('not_found', 'No invite link yet');
      return c.json(view(invite));
    })
    .post('/invite/reset', async (c) => {
      const invite = await invites.reset(c.get('scope'), clock.now());
      logInfo('invite reset', { workspaceId: c.get('scope').workspaceId });
      return c.json(view(invite));
    })
    .post('/invite/email', async (c) => {
      if (emailAddress === null) throw new EaraError('not_found', 'Email is not set up');
      const { email } = await parseJsonBody(c, InviteByEmail);
      const scope = c.get('scope');
      const now = clock.now();
      const invite = (await invites.current(scope, now)) ?? (await invites.reset(scope, now));
      await emailInvite(jobs, scope, invite, email, now);
      return c.body(null, 202);
    });
}
