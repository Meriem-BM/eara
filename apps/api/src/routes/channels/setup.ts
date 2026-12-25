import {
  type AssistantStore,
  CHANNEL_NAMES,
  type ChannelName,
  type ChannelSetup,
} from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';

/** GET /channels/setup: which channels this server offers. Only the owner sees what's missing. */
export function channelSetupRoutes(
  missing: Record<ChannelName, string[]>,
  assistants: AssistantStore,
): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().get('/channels/setup', async (c) => {
    const { canEdit } = await assistants.get(c.get('scope'));
    const setup = Object.fromEntries(
      CHANNEL_NAMES.map((channel) => [
        channel,
        { ready: missing[channel].length === 0, missing: canEdit ? missing[channel] : [] },
      ]),
    ) as ChannelSetup;
    return c.json(setup);
  });
}
