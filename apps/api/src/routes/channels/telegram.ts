import { signLinkCode } from '@eara/channels';
import type { Clock } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';

export interface TelegramConfig {
  botUsername: string;
  webhookSecret: string;
}

/** POST /channels/telegram/link: how a signed-in member connects a chat. */
export function telegramLink(
  telegram: TelegramConfig,
  deps: { linkSecret: string; clock: Clock },
): Hono<ScopeEnv> {
  return new Hono<ScopeEnv>().post('/channels/telegram/link', (c) => {
    const code = signLinkCode(c.get('scope'), deps.linkSecret, deps.clock.now());
    return c.json({
      url: `https://t.me/${telegram.botUsername}?start=${code}`,
      groupUrl: `https://t.me/${telegram.botUsername}?startgroup=${code}`,
    });
  });
}
