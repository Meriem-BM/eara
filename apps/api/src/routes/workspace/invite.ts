import { logInfo } from '@eara/config';
import { type Clock, EaraError, type InviteStore, type InviteView } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';

/** GET /invite and POST /invite/reset: the workspace's invite link, for its owner only. */
export function inviteRoutes(invites: InviteStore, clock: Clock): Hono<ScopeEnv> {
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
    });
}
