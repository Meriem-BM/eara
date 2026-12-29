import type { TelegramClient } from '@eara/channels';
import { logError } from '@eara/config';
import type { WatchDeps } from '../alerts/types/alerts.ts';
import type { WorkerEnv } from '../config/env.ts';

/** Where alerts go: a Telegram chat, or only the log until one is set. */
export function connectAlerts(
  { ALERT_TELEGRAM_CHAT_ID: chatId }: WorkerEnv,
  telegram: TelegramClient | null,
): WatchDeps['send'] {
  return async (text) => {
    logError('alert', { text });
    if (chatId !== undefined) await telegram?.sendMessage(chatId, text);
  };
}
