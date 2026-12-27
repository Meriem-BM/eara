import type { ChannelSetup } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';

/** GET /channels/setup: which channels this server offers. */
export const channelSetupRoutes = (offered: ChannelSetup): Hono<ScopeEnv> =>
  new Hono<ScopeEnv>().get('/channels/setup', (c) => c.json(offered));
