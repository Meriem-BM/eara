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
/** Telegram refuses a longer message. */
const MAX_LENGTH = 4096;
const BACKOFF_MS = 500;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createTelegramClient(options: TelegramClientOptions): TelegramClient {
  const sleep = options.sleep ?? wait;
  const url = `https://api.telegram.org/bot${options.token}/sendMessage`;
  const sendPart = async (chatId: string, text: string) => {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      if (attempt > 0) await sleep(BACKOFF_MS * 2 ** (attempt - 1));
      const status = await post(options, url, JSON.stringify({ chat_id: chatId, text }));
      if (status !== null && status < 300) return;
      // A refused request (bad chat, bot blocked) fails the same way every time.
      if (status !== null && status !== 429 && status < 500) break;
    }
    throw new EaraError('channel_unavailable', 'Telegram did not accept the message');
  };
  return {
    sendMessage: async (chatId, text) => {
      for (const part of parts(text)) {
        await sendPart(chatId, part);
      }
    },
  };
}

/** The text in messages Telegram takes: split at line breaks, a too-long line cut. */
function parts(text: string): string[] {
  const lines = text
    .split('\n')
    .flatMap((line) =>
      line.length <= MAX_LENGTH
        ? [line]
        : Array.from({ length: Math.ceil(line.length / MAX_LENGTH) }, (_, index) =>
            line.slice(index * MAX_LENGTH, (index + 1) * MAX_LENGTH),
          ),
    );
  const result: string[] = [];
  let current: string | null = null;
  for (const line of lines) {
    if (current !== null && current.length + 1 + line.length <= MAX_LENGTH) {
      current = `${current}\n${line}`;
    } else {
      if (current !== null) result.push(current);
      current = line;
    }
  }
  if (current !== null) result.push(current);
  return result;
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
