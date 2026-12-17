import { type GoogleClient, readState, signState } from '@eara/channels';
import { logInfo } from '@eara/config';
import {
  type CalendarAccountStore,
  type CalendarStatus,
  type Clock,
  EaraError,
  GoogleConnect,
  type GoogleConnected,
  type GoogleStart,
  isEaraError,
} from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';
import { parseJsonBody } from '../../validation/body.ts';

export interface CalendarDeps {
  accounts: CalendarAccountStore;
  google: GoogleClient;
  /** Signs the sign-in's state, so Google's redirect finishes only for who started it. */
  stateKey: Buffer;
  clock: Clock;
}

/** A member's own Google Calendar: connect, see, disconnect. Nobody else's. */
export function calendarRoutes(deps: CalendarDeps): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .get('/calendar', async (c) => {
      const account = await deps.accounts.get(c.get('scope'));
      const status: CalendarStatus = {
        google: account === null ? null : { email: account.email, status: account.status },
      };
      return c.json(status);
    })
    .post('/calendar/google/start', (c) => {
      const scope = c.get('scope');
      const state = signState(
        { workspaceId: scope.workspaceId, personId: scope.personId },
        deps.stateKey,
        deps.clock.now(),
      );
      const start: GoogleStart = { url: deps.google.authUrl(state) };
      return c.json(start);
    })
    .post('/calendar/google/connect', async (c) => {
      const body = await parseJsonBody(c, GoogleConnect);
      const scope = c.get('scope');
      const subject = readState(body.state, deps.stateKey, deps.clock.now());
      if (subject?.workspaceId !== scope.workspaceId || subject.personId !== scope.personId) {
        throw new EaraError(
          'forbidden',
          'This sign-in was started by someone else, or too long ago',
        );
      }
      const account = await deps.google.exchange(body.code);
      await deps.accounts.save(scope, account);
      logInfo('calendar connected', { personId: scope.personId });
      const connected: GoogleConnected = { email: account.email };
      return c.json(connected);
    })
    .delete('/calendar/google', async (c) => {
      const scope = c.get('scope');
      const account = await deps.accounts.get(scope);
      if (account !== null) {
        // Removed here even if Google can't take the access back now: it then lapses unused.
        await deps.google.revoke(account.refreshToken).catch((error: unknown) => {
          if (!isEaraError(error)) throw error;
          logInfo('calendar revoke failed', { personId: scope.personId, code: error.code });
        });
        await deps.accounts.remove(scope);
      }
      logInfo('calendar disconnected', { personId: scope.personId });
      return c.body(null, 204);
    });
}
