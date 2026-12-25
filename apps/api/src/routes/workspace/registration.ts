import type { createRegistration } from '@eara/channels';
import { logInfo } from '@eara/config';
import { JoinBody, NewWorkspace, type WorkspaceCreated } from '@eara/core';
import { Hono } from 'hono';
import type { UserEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/request.ts';

export function registrationRoutes(
  registration: ReturnType<typeof createRegistration>,
): Hono<UserEnv> {
  return new Hono<UserEnv>()
    .get('/workspaces', async (c) => c.json(await registration.membershipsOf(c.get('email'))))
    .post('/workspaces', async (c) => {
      const body = await parseJsonBody(c, NewWorkspace);
      const { workspaceId, created } = await registration.signUp(c.get('email'), body);
      logInfo('company signed up', { workspaceId, created });
      return c.json({ workspaceId } satisfies WorkspaceCreated);
    })
    .post('/join/:code', async (c) => {
      const body = await parseJsonBody(c, JoinBody);
      const { workspaceId, personId } = await registration.join(
        c.req.param('code'),
        c.get('email'),
        body.yourName,
      );
      logInfo('member joined', { workspaceId, personId });
      return c.json({ workspaceId } satisfies WorkspaceCreated);
    });
}
