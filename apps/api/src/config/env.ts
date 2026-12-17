import { z } from 'zod';

/** Empty means not set, as .env.example leaves them. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

// Each channel is on when all of its variables are set, and off when none are.
// Only the webhook side: the worker holds the bot's token and sends the replies.
const TELEGRAM = ['TELEGRAM_BOT_USERNAME', 'TELEGRAM_WEBHOOK_SECRET'] as const;
const EMAIL = ['EMAIL_DOMAIN', 'EMAIL_INBOUND_SECRET', 'EMAIL_AUTHSERV_ID'] as const;
const RESEND = ['RESEND_WEBHOOK_SECRET'] as const;
const MEETINGS = [
  'RECALL_API_KEY',
  'RECALL_REGION',
  'RECALL_WEBHOOK_SECRET',
  'VOICE_PAGE_URL',
  'VOICE_REALTIME_URL',
  'VOICE_SESSION_SECRET',
] as const;
const CALENDAR = [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REDIRECT_URL',
  'CALENDAR_TOKEN_KEY',
] as const;

/** 32 bytes, base64: the key that seals calendar tokens. */
export const calendarKey = z
  .string()
  .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes, base64');

const ApiEnvFields = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  DATABASE_URL: z.url(),
  DATABASE_WORKER_URL: z.url(),
  // The identity provider that signs users in: its public keys, and the issuer and
  // audience its tokens must name.
  AUTH_JWKS_URL: z.url(),
  AUTH_ISSUER: z.string().min(1),
  AUTH_AUDIENCE: z.string().min(1),
  /** Who answers questions: ask's fixed pipeline, or the agent loop once its evals match. */
  ASK_ENGINE: z.enum(['pipeline', 'agent']).default('pipeline'),
  TELEGRAM_BOT_USERNAME: optional(z.string().regex(/^\w+$/)),
  TELEGRAM_WEBHOOK_SECRET: optional(z.string().min(16)),
  EMAIL_DOMAIN: optional(z.string().min(1)),
  EMAIL_INBOUND_SECRET: optional(z.string().min(16)),
  EMAIL_AUTHSERV_ID: optional(z.string().min(1)),
  /** The assistant's own address: the signing secret of Resend's webhook (the worker reads the mail). */
  RESEND_WEBHOOK_SECRET: optional(z.string().startsWith('whsec_')),
  /** Signs Telegram link codes. Needed once any channel is on. */
  CHANNEL_LINK_SECRET: optional(z.string().min(32)),
  RECALL_API_KEY: optional(z.string().min(1)),
  /** e.g. us-east-1, eu-central-1 */
  RECALL_REGION: optional(z.string().regex(/^[a-z]+-[a-z]+-\d$/)),
  /** The workspace secret from Recall's dashboard, "whsec_…". */
  RECALL_WEBHOOK_SECRET: optional(z.string().startsWith('whsec_')),
  /** The voice worker's page the bot opens, and its socket for live events. */
  VOICE_PAGE_URL: optional(z.url({ protocol: /^https$/ })),
  VOICE_REALTIME_URL: optional(z.url({ protocol: /^wss$/ })),
  /** Signs the session the bot carries to the voice worker; the worker has the same one. */
  VOICE_SESSION_SECRET: optional(z.string().min(32)),
  /** Members' Google Calendars (read-only): the OAuth client, and its redirect (the web app's callback page). */
  GOOGLE_CLIENT_ID: optional(z.string().min(1)),
  GOOGLE_CLIENT_SECRET: optional(z.string().min(1)),
  GOOGLE_REDIRECT_URL: optional(z.url({ protocol: /^https?$/ })),
  /** Seals calendar refresh tokens: 32 random bytes, base64. */
  CALENDAR_TOKEN_KEY: optional(calendarKey),
});

const ApiEnv = ApiEnvFields.superRefine((env, ctx) => {
  const missing = (names: readonly (keyof typeof env)[]) =>
    names.filter((name) => env[name] === undefined);
  for (const group of [TELEGRAM, EMAIL, RESEND, MEETINGS, CALENDAR]) {
    const absent = missing(group);
    if (absent.length > 0 && absent.length < group.length) {
      for (const name of absent)
        ctx.addIssue({ code: 'custom', path: [name], message: 'required' });
    }
  }
  const anyChannel = [...TELEGRAM, ...EMAIL, ...RESEND].some((name) => env[name] !== undefined);
  if (anyChannel && env.CHANNEL_LINK_SECRET === undefined) {
    ctx.addIssue({ code: 'custom', path: ['CHANNEL_LINK_SECRET'], message: 'required' });
  }
});
export type ApiEnv = z.infer<typeof ApiEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readApiEnv(source: NodeJS.ProcessEnv): ApiEnv {
  const parsed = ApiEnv.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
