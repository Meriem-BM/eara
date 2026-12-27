import type { TelegramConfig } from '../common/types/app.ts';
import type { ApiEnv } from '../config/env.ts';

/** Telegram, Discord and the assistant's mail, each null until set. Null when none can be linked. */
export function connectChannels(env: ApiEnv) {
  if (!env.CHANNEL_LINK_SECRET) return null;
  return {
    linkSecret: env.CHANNEL_LINK_SECRET,
    telegram: telegram(env),
    discord: env.DISCORD_APPLICATION_ID ? { applicationId: env.DISCORD_APPLICATION_ID } : null,
    resend: env.RESEND_WEBHOOK_SECRET ? { webhookSecret: env.RESEND_WEBHOOK_SECRET } : null,
  };
}

function telegram(env: ApiEnv): TelegramConfig | null {
  const { TELEGRAM_BOT_USERNAME: botUsername, TELEGRAM_WEBHOOK_SECRET: webhookSecret } = env;
  const channelsUrl = new URL('/home/channels', env.APP_URL).href;
  return botUsername && webhookSecret ? { botUsername, webhookSecret, channelsUrl } : null;
}
