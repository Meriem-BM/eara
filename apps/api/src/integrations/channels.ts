import type { ApiEnv } from '../config/env.ts';
import type { ChannelDeps } from '../routes/channels/links.ts';

/** Telegram and email, each null until its settings are there; null when none can be linked. */
export function connectChannels(env: ApiEnv) {
  if (!env.CHANNEL_LINK_SECRET) return null;
  return {
    linkSecret: env.CHANNEL_LINK_SECRET,
    telegram: telegram(env),
    email: email(env),
    resend: env.RESEND_WEBHOOK_SECRET ? { webhookSecret: env.RESEND_WEBHOOK_SECRET } : null,
  };
}

function telegram(env: ApiEnv): ChannelDeps['telegram'] {
  const { TELEGRAM_BOT_USERNAME: botUsername, TELEGRAM_WEBHOOK_SECRET: webhookSecret } = env;
  return botUsername && webhookSecret ? { botUsername, webhookSecret } : null;
}

function email(env: ApiEnv): ChannelDeps['email'] {
  const {
    EMAIL_DOMAIN: domain,
    EMAIL_INBOUND_SECRET: inboundSecret,
    EMAIL_AUTHSERV_ID: authservId,
  } = env;
  return domain && inboundSecret && authservId ? { domain, inboundSecret, authservId } : null;
}
