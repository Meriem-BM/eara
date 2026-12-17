import { TelegramLink } from '@eara/core';
import { ApiError, api } from './api.ts';

/** The link that opens a private chat with the assistant, or null when this server has no Telegram bot. */
export async function telegramLink(workspaceId: string): Promise<TelegramLink | null> {
  try {
    return await api(TelegramLink, '/channels/telegram/link', { method: 'POST', workspaceId });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
