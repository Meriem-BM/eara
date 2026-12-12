import { EaraError } from '@eara/core';

// Replies go out through the Bot API. The token is part of the URL, so no error
// raised here carries the URL, the response or the text.

export interface TelegramClient {
  sendMessage(chatId: string, text: string): Promise<void>;
}

export interface TelegramClientOptions {
  token: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  /** Waits between retries; tests pass one that doesn't wait. */
  sleep?: (ms: number) => Promise<void>;
}

const MAX_RETRIES = 2;
const BACKOFF_MS = 500;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createTelegramClient(options: TelegramClientOptions): TelegramClient {
  const sleep = options.sleep ?? wait;
  const url = `https://api.telegram.org/bot${options.token}/sendMessage`;
  return {
    sendMessage: async (chatId, text) => {
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
        if (attempt > 0) await sleep(BACKOFF_MS * 2 ** (attempt - 1));
        const status = await post(options, url, JSON.stringify({ chat_id: chatId, text }));
        if (status !== null && status < 300) return;
        // A refused request (bad chat, bot blocked) fails the same way every time.
        if (status !== null && status !== 429 && status < 500) break;
      }
      throw new EaraError('channel_unavailable', 'Telegram did not accept the message');
    },
  };
}

/** The response status, or null when the request didn't complete (network, timeout). */
async function post(options: TelegramClientOptions, url: string, body: string) {
  try {
    const response = await options.fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
    return response.status;
  } catch {
    // The error names the URL, which holds the token: it is replaced by a retry, or by
    // channel_unavailable once retries run out.
    return null;
  }
}
