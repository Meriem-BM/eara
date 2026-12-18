import { signLinkCode } from '@eara/channels';
import type { Clock } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';

export interface DiscordConfig {
  applicationId: string;
}

/** Read channels, read their history, write in them: nothing more. */
const BOT_PERMISSIONS = (1 << 10) | (1 << 11) | (1 << 16);

/**
 * POST /channels/discord/link: a signed-in member's code, which they send the bot to
 * link their direct messages or a channel, and the link that adds the bot to a server.
 */
export function discordLink(
  discord: DiscordConfig,
  deps: { linkSecret: string; clock: Clock },
): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().post('/channels/discord/link', (c) => {
    const code = signLinkCode(c.get('scope'), deps.linkSecret, deps.clock.now());
    const query = new URLSearchParams({
      client_id: discord.applicationId,
      scope: 'bot',
      permissions: String(BOT_PERMISSIONS),
    });
    return c.json({ code, addUrl: `https://discord.com/oauth2/authorize?${query}` });
  });
}
