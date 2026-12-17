import type { TeamStore } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';

/** GET /members and GET /me/channels, for any member: the dashboard's Team and Channels. */
export function teamRoutes(team: TeamStore): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>()
    .get('/members', async (c) => c.json(await team.members(c.get('scope'))))
    .get('/me/channels', async (c) => c.json(await team.myChannels(c.get('scope'))));
}
