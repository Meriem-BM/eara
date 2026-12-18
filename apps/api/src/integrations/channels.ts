import type { ApiEnv } from '../config/env.ts';
import type { ChannelDeps } from '../routes/channels/links.ts';

/** Telegram, Discord and the assistant's mail, each null until set; null when none can be linked. */
export function connectChannels(env: ApiEnv) {
  if (!env.CHANNEL_LINK_SECRET) return null;
  return {
    linkSecret: env.CHANNEL_LINK_SECRET,
    telegram: telegram(env),
    discord: env.DISCORD_APPLICATION_ID ? { applicationId: env.DISCORD_APPLICATION_ID } : null,
    resend: env.RESEND_WEBHOOK_SECRET ? { webhookSecret: env.RESEND_WEBHOOK_SECRET } : null,
  };
}

function telegram(env: ApiEnv): ChannelDeps['telegram'] {
  const { TELEGRAM_BOT_USERNAME: botUsername, TELEGRAM_WEBHOOK_SECRET: webhookSecret } = env;
  return botUsername && webhookSecret ? { botUsername, webhookSecret } : null;
}
