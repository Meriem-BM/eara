import { z } from 'zod';

// The settings of each outside service, described once. An app takes the ones it needs.

const text = z.string().min(1);
const secret = (length: number) => z.string().min(length);
const webhookSecret = z.string().startsWith('whsec_');

/** Sends messages as the bot. */
export const TelegramBot = z.object({ TELEGRAM_BOT_TOKEN: text });

/** Receives what people write to the bot. */
export const TelegramWebhook = z.object({
  TELEGRAM_BOT_USERNAME: z.string().regex(/^\w+$/),
  TELEGRAM_WEBHOOK_SECRET: secret(16),
});

/** Mail members forward to their own secret address. */
export const ForwardedEmail = z.object({
  EMAIL_DOMAIN: text,
  EMAIL_INBOUND_SECRET: secret(16),
  EMAIL_AUTHSERV_ID: text,
});

/** Reads and sends the assistant's own mail. */
export const Resend = z.object({ RESEND_API_KEY: z.string().startsWith('re_') });

/** Hears that mail arrived for the assistant. */
export const ResendWebhook = z.object({ RESEND_WEBHOOK_SECRET: webhookSecret });

/** Sends bots to meetings and fetches transcripts. */
export const Recall = z.object({
  RECALL_API_KEY: text,
  RECALL_REGION: z.string().regex(/^[a-z]+-[a-z]+-\d$/),
});

/** Hears that a meeting's transcript is ready. */
export const RecallWebhook = z.object({ RECALL_WEBHOOK_SECRET: webhookSecret });

/** The voice page a bot opens, and the secret its meeting sessions are signed with. */
export const VoicePage = z.object({
  VOICE_PAGE_URL: z.url({ protocol: /^https$/ }),
  VOICE_REALTIME_URL: z.url({ protocol: /^wss$/ }),
  VOICE_SESSION_SECRET: secret(32),
});

/** Members' calendars: the OAuth client, and the key that seals their tokens. */
export const GoogleCalendar = z.object({
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  GOOGLE_REDIRECT_URL: z.url({ protocol: /^https?$/ }),
  CALENDAR_TOKEN_KEY: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes, base64'),
});
