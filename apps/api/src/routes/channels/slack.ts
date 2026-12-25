import { logInfo } from '@eara/config';
import { signState } from '@eara/connect';
import { EaraError, type Scope, type SlackStatus, type SlackWelcomeJob } from '@eara/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { SlackDeps } from '../../common/types/app.ts';
import type { ScopeEnv } from '../../common/types/context.ts';
import { requireOwnState } from '../../common/utils/connect-state.ts';
import { parseJsonBody } from '../../validation/request.ts';

const SlackConnect = z.object({ code: z.string().min(1), state: z.string().min(1) }).strict();

/** Which Slack the company has. The owner adds Eara to it, or removes it. */
export function slackRoutes(deps: SlackDeps): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .get('/slack', async (c) => {
      const install = await deps.installs.get(c.get('scope'));
      const status: SlackStatus = {
        teamId: install?.teamId ?? null,
        teamName: install?.teamName ?? null,
      };
      return c.json(status);
    })
    .post('/slack/start', async (c) => {
      const scope = c.get('scope');
      await requireOwner(deps, scope);
      const state = signState(scope, deps.stateKey, deps.clock.now());
      return c.json({ url: deps.signIn.authUrl(state) });
    })
    .post('/slack/connect', async (c) => {
      const body = await parseJsonBody(c, SlackConnect);
      const scope = c.get('scope');
      requireOwnState(body.state, scope, deps.stateKey, deps.clock.now());

      const { install, addedBy } = await deps.signIn.exchange(body.code);
      await deps.installs.save(scope, install);
      logInfo('slack added', { workspaceId: scope.workspaceId });
      if (addedBy !== null) await greet(deps, scope, { teamId: install.teamId, user: addedBy });

      const { teamId, teamName } = install;
      const added: SlackStatus = { teamId, teamName };
      return c.json(added);
    })
    .delete('/slack', async (c) => {
      const scope = c.get('scope');
      await requireOwner(deps, scope);
      const install = await deps.installs.get(scope);
      if (install !== null) {
        await deps.signIn.revoke(install.botToken);
        await deps.installs.remove(scope);
      }
      logInfo('slack removed', { workspaceId: scope.workspaceId });
      return c.body(null, 204);
    });
}

/** Once per person and Slack, however often they add it. */
async function greet(deps: SlackDeps, scope: Scope, payload: SlackWelcomeJob): Promise<void> {
  const dedupeKey = `${scope.workspaceId}:${payload.teamId}:${payload.user}`;
  await deps.jobs.enqueue(
    { kind: 'slack_welcome', dedupeKey, workspaceId: scope.workspaceId, payload },
    deps.clock.now(),
  );
}

async function requireOwner(deps: SlackDeps, scope: Scope): Promise<void> {
  if (!(await deps.assistants.get(scope)).canEdit) {
    throw new EaraError('forbidden', 'Only the owner can change the company’s Slack');
  }
}
