import { signLinkCode } from '@eara/channels';
import type { Clock } from '@eara/core';
import { Hono } from 'hono';
import type { ChannelDeps, DiscordConfig, TelegramConfig } from '../../common/types/app.ts';
import type { ScopeEnv } from '../../common/types/context.ts';

// How a signed-in member connects a chat: a code that says who they are, sent to the bot.

interface LinkDeps {
  linkSecret: string;
  clock: Clock;
}

/** Discord's permission bits: read channels, read their history, write in them. */
const BOT_PERMISSIONS = (1 << 10) | (1 << 11) | (1 << 16);

export function channelLinks(deps: ChannelDeps): Hono<ScopeEnv> {
  const app = new Hono<ScopeEnv>();
  if (deps.telegram !== null) app.route('/', telegramLink(deps.telegram, deps));
  if (deps.discord !== null) app.route('/', discordLink(deps.discord, deps));
  return app;
}

/** POST /channels/telegram/link: opens the bot in a private chat, or adds it to a group. */
function telegramLink({ botUsername }: TelegramConfig, deps: LinkDeps): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().post('/channels/telegram/link', (c) => {
    const code = signLinkCode(c.get('scope'), deps.linkSecret, deps.clock.now());
    return c.json({
      url: `https://t.me/${botUsername}?start=${code}`,
      groupUrl: `https://t.me/${botUsername}?startgroup=${code}`,
    });
  });
}

/** POST /channels/discord/link: the code to send the bot, and the link that adds it to a server. */
function discordLink({ applicationId }: DiscordConfig, deps: LinkDeps): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().post('/channels/discord/link', (c) => {
    const code = signLinkCode(c.get('scope'), deps.linkSecret, deps.clock.now());
    const query = new URLSearchParams({
      client_id: applicationId,
      scope: 'bot',
      permissions: String(BOT_PERMISSIONS),
    });
    return c.json({ code, addUrl: `https://discord.com/oauth2/authorize?${query}` });
  });
}
