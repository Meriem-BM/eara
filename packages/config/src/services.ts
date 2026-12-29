import { z } from 'zod';

// The settings of each outside service, described once. An app takes the ones it needs.

const text = z.string().min(1);
const secret = (length: number) => z.string().min(length);
const webhookSecret = z.string().startsWith('whsec_');
/** A key for sealing tokens at rest. */
const sealingKey = z
  .string()
  .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes, base64');

const daily = (fallback: number) => z.coerce.number().int().nonnegative().default(fallback);

/** How many questions may be asked a day: every answer is paid for. */
export const QuestionLimits = z.object({
  DAILY_QUESTIONS_PER_PERSON: daily(100),
  DAILY_QUESTIONS_PER_COMPANY: daily(300),
  DAILY_QUESTIONS_TOTAL: daily(1_000),
});

/** Sends messages as the bot. */
export const TelegramBot = z.object({ TELEGRAM_BOT_TOKEN: text });

/** Receives what people write to the bot. */
export const TelegramWebhook = z.object({
  TELEGRAM_BOT_USERNAME: z.string().regex(/^\w+$/),
  TELEGRAM_WEBHOOK_SECRET: secret(16),
});

/** The Discord bot, as members add it to a server: the link that adds it. */
export const DiscordApp = z.object({ DISCORD_APPLICATION_ID: z.string().regex(/^\d+$/) });

/** The Discord bot itself: hears messages, links members with their code, answers. */
export const DiscordBot = z.object({ DISCORD_BOT_TOKEN: text });

/** Eara's one address, which every company writes to, copies and invites. */
export const AssistantEmail = z.object({ EMAIL_ADDRESS: z.email().toLowerCase() });

/** Reads and sends the assistant's own mail. */
export const Resend = z.object({ RESEND_API_KEY: z.string().startsWith('re_') });

/** Where people write to whoever runs Eara, and the inbox those emails are passed on to. */
export const Contact = z.object({
  CONTACT_ADDRESS: z.email().toLowerCase(),
  CONTACT_FORWARD_TO: z.email().toLowerCase(),
});

/** Lets invited people sign up when sign-up is closed to everyone else. */
export const Clerk = z.object({ CLERK_SECRET_KEY: text });

/** Hears that mail arrived for the assistant. */
export const ResendWebhook = z.object({ RESEND_WEBHOOK_SECRET: webhookSecret });

/** Sends bots to meetings and fetches transcripts. */
export const Recall = z.object({
  RECALL_API_KEY: text,
  RECALL_REGION: z.string().regex(/^[a-z]+-[a-z]+-\d$/),
});

/** How long a company's meetings may run a day: every minute of one is paid for. */
export const MeetingLimits = z.object({ DAILY_MEETING_MINUTES_PER_COMPANY: daily(120) });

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
  CALENDAR_TOKEN_KEY: sealingKey,
});

/** Members' GitHub: our GitHub App, and the key that seals their tokens. */
export const Github = z.object({
  /** The app's name in its address: github.com/apps/<this>. */
  GITHUB_APP_NAME: z.string().regex(/^[a-z0-9-]+$/),
  GITHUB_CLIENT_ID: text,
  GITHUB_CLIENT_SECRET: text,
  GITHUB_TOKEN_KEY: sealingKey,
});

/** Searches the web and reads pages. */
export const Tavily = z.object({ TAVILY_API_KEY: z.string().startsWith('tvly-') });

/** How often a company may use the web a day: every company shares the same credits. */
export const WebLimits = z.object({ DAILY_WEB_LOOKUPS_PER_COMPANY: daily(30) });

/** Adds Eara to a company's Slack (the owner's consent), and checks Slack's requests. */
export const SlackApp = z.object({
  SLACK_CLIENT_ID: text,
  SLACK_CLIENT_SECRET: text,
  SLACK_SIGNING_SECRET: text,
  SLACK_TOKEN_KEY: sealingKey,
});

/** Reads and writes in the companies' Slacks, with the tokens the API sealed. */
export const SlackBot = z.object({ SLACK_TOKEN_KEY: sealingKey });

/** Where agent runs and model calls are watched: a Langfuse project's keys. */
export const Langfuse = z.object({
  LANGFUSE_BASE_URL: z.url({ protocol: /^https?$/ }),
  LANGFUSE_PUBLIC_KEY: z.string().startsWith('pk-lf-'),
  LANGFUSE_SECRET_KEY: z.string().startsWith('sk-lf-'),
});

/**
 * What traces carry. Words (questions, answers, what tools read) only where nobody's
 * real data is: dev and evals. Everywhere else, ids, counts, times and costs.
 */
export const Tracing = z.object({
  TELEMETRY_CONTENT: z.enum(['full', 'metadata']).default('metadata'),
  TELEMETRY_ENVIRONMENT: z
    .string()
    .regex(/^[a-z][a-z0-9_-]*$/)
    .default('production'),
});
