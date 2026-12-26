import { logInfo } from '@eara/config';
import { signState } from '@eara/connect';
import {
  type GithubConnected,
  type GithubStatus,
  isEaraError,
  SignInReturn,
  type SignInStart,
} from '@eara/core';
import { withGithubAccess } from '@eara/integrations';
import { Hono } from 'hono';
import type { GithubDeps } from '../../common/types/app.ts';
import type { ScopeEnv } from '../../common/types/context.ts';
import { requireOwnState, verifierOf } from '../../common/utils/connect-state.ts';
import { parseJsonBody } from '../../validation/request.ts';

/** A member's own GitHub: connect, see, disconnect. Nobody else's. */
export function githubRoutes(deps: GithubDeps): Hono<ScopeEnv> {
  const { connections, signIn, stateKey, clock, repositoriesUrl } = deps;
  return new Hono<ScopeEnv>()
    .get('/github', async (c) => {
      const connection = await connections.get(c.get('scope'));
      const status: GithubStatus = {
        github: connection && { account: connection.account, status: connection.status },
        repositoriesUrl,
      };
      return c.json(status);
    })
    .post('/github/start', (c) => {
      const state = signState(c.get('scope'), stateKey, clock.now());
      const start: SignInStart = { url: signIn.authUrl(state, verifierOf(state, stateKey)) };
      return c.json(start);
    })
    .post('/github/connect', async (c) => {
      const { code, state } = await parseJsonBody(c, SignInReturn);
      const scope = c.get('scope');
      requireOwnState(state, scope, stateKey, clock.now());
      const connection = await signIn.exchange(code, verifierOf(state, stateKey));
      await connections.save(scope, connection);
      logInfo('github connected', { personId: scope.personId });
      const connected: GithubConnected = { account: connection.account };
      return c.json(connected);
    })
    .delete('/github', async (c) => {
      const scope = c.get('scope');
      // Removed here even if GitHub can't take the access back now: it then lapses unused.
      await withGithubAccess(deps, scope, signIn.revoke).catch((error: unknown) => {
        if (!isEaraError(error)) throw error;
        logInfo('github revoke failed', { personId: scope.personId, code: error.code });
      });
      await connections.remove(scope);
      logInfo('github disconnected', { personId: scope.personId });
      return c.body(null, 204);
    });
}
