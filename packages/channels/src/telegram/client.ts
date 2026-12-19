import { EaraError } from '@eara/core';
import { z } from 'zod';
import type { TelegramClient, TelegramClientOptions } from '../common/types/telegram.ts';
import { jsonOf, request } from '../common/utils/http.ts';
import { splitText } from '../common/utils/split-text.ts';

// Replies go out through the Bot API. The token is part of the URL, so no error
// raised here carries the URL, the response or the text.

const TIMEOUT_MS = 10_000;
/** Telegram refuses a longer message. */
const MAX_LENGTH = 4096;

const Sent = z.object({ result: z.object({ message_id: z.number().int() }) });

export function createTelegramClient(options: TelegramClientOptions): TelegramClient {
  const url = `https://api.telegram.org/bot${options.token}/sendMessage`;
  const http = { ...options, timeoutMs: options.timeoutMs ?? TIMEOUT_MS };
  return {
    sendMessage: async (chatId, text) => {
      let last: string | null = null;
      for (const part of splitText(text, MAX_LENGTH)) {
        const response = await request(http, url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text: part }),
        });
        if (!response?.ok) {
          throw new EaraError('channel_unavailable', 'Telegram did not accept the message');
        }
        const sent = Sent.safeParse(await jsonOf(response));
        last = sent.success ? String(sent.data.result.message_id) : null;
      }
      return last;
    },
  };
}
