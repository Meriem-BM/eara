import { readState, type SlackSignIn, signState } from '@eara/channels';
import { logInfo } from '@eara/config';
import {
  type AssistantStore,
  type Clock,
  EaraError,
  type JobQueue,
  type Scope,
  type SlackInstallStore,
  type SlackStatus,
} from '@eara/core';
import { Hono } from 'hono';
import { z } from 'zod';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/body.ts';

export interface SlackDeps {
  installs: SlackInstallStore;
  signIn: SlackSignIn;
  /** Checks that a request to the events webhook came from Slack. */
  signingSecret: string;
  /** Signs the install's state, so Slack's redirect finishes only for who started it. */
  stateKey: Buffer;
  assistants: AssistantStore;
  /** Where the webhook queues messages, for the worker. */
  jobs: JobQueue;
  clock: Clock;
}

const SlackConnect = z.object({ code: z.string().min(1), state: z.string().min(1) }).strict();

/** Which Slack the company has; the owner adds Eara to it, or removes it. */
export function slackRoutes(deps: SlackDeps): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .get('/slack', async (c) => {
      const install = await deps.installs.get(c.get('scope'));
      const status: SlackStatus = { teamName: install?.teamName ?? null };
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
      const subject = readState(body.state, deps.stateKey, deps.clock.now());
      if (subject?.workspaceId !== scope.workspaceId || subject.personId !== scope.personId) {
        throw new EaraError(
          'forbidden',
          'This install was started by someone else, or too long ago',
        );
      }
      const install = await deps.signIn.exchange(body.code);
      await deps.installs.save(scope, install);
      logInfo('slack added', { workspaceId: scope.workspaceId });
      return c.json({ teamName: install.teamName });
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

async function requireOwner(deps: SlackDeps, scope: Scope): Promise<void> {
  if (!(await deps.assistants.get(scope)).canEdit) {
    throw new EaraError('forbidden', 'Only the owner can change the company’s Slack');
  }
}
