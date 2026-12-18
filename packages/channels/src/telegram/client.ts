import { EaraError } from '@eara/core';
import type { TelegramClient, TelegramClientOptions } from '../common/types/telegram.ts';
import { request } from '../common/utils/http.ts';
import { splitText } from '../common/utils/split-text.ts';

// Replies go out through the Bot API. The token is part of the URL, so no error
// raised here carries the URL, the response or the text.

const TIMEOUT_MS = 10_000;
/** Telegram refuses a longer message. */
const MAX_LENGTH = 4096;

export function createTelegramClient(options: TelegramClientOptions): TelegramClient {
  const url = `https://api.telegram.org/bot${options.token}/sendMessage`;
  const http = { ...options, timeoutMs: options.timeoutMs ?? TIMEOUT_MS };
  return {
    sendMessage: async (chatId, text) => {
      for (const part of splitText(text, MAX_LENGTH)) {
        const response = await request(http, url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: part }),
        });
        if (!response?.ok) {
          throw new EaraError('channel_unavailable', 'Telegram did not accept the message');
        }
      }
    },
  };
}
