import { logInfo } from '@eara/config';
import { EaraError, InviteByEmail, type InviteView } from '@eara/core';
import { Hono } from 'hono';
import type { OnboardingDeps } from '../../common/types/app.ts';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/request.ts';

type InviteDeps = Pick<OnboardingDeps, 'invites' | 'jobs' | 'clock' | 'emailAddress'>;

/**
 * GET /invite and POST /invite/reset: the workspace's invite link, for its owner only.
 * POST /invite/email has Eara send that link to someone.
 */
export function inviteRoutes({ invites, jobs, clock, emailAddress }: InviteDeps): Hono<ScopeEnv> {
  const view = (invite: { code: string; expiresAt: Date }): InviteView => ({
    code: invite.code,
    expiresAt: invite.expiresAt.toISOString(),
  });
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
      // Once a day for each address, so nobody's inbox can be filled from here.
      const dedupeKey = `${scope.workspaceId}:${email}:${now.toISOString().slice(0, 10)}`;
      const payload = { scope, email, ...view(invite) };
      const { workspaceId } = scope;
      await jobs.enqueue({ kind: 'team_invitation', dedupeKey, workspaceId, payload }, now);
      return c.body(null, 202);
    });
}
