import { type HttpOptions, jsonOf, request } from '@eara/connect';
import { EaraError } from '@eara/core';
import { z } from 'zod';
import { splitText } from '../common/formatters.ts';

// Replies go out through the Bot API. The token is part of the URL, so no error
// raised here carries the URL, the response or the text.

export interface TelegramClient {
  /**
   * Sends it (in parts when long). Gives the last part's message id, so a reaction to it
   * can be traced, or null when Telegram's reply didn't say.
   */
  sendMessage(chatId: string, text: string): Promise<string | null>;
}

export interface TelegramClientOptions extends HttpOptions {
  token: string;
}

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
          // A preview would open the link before anyone chose to, and tell its site what is in it.
          body: JSON.stringify({
            chat_id: chatId,
            text: part,
            link_preview_options: { is_disabled: true },
          }),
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
