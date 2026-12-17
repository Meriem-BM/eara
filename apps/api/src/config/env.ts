import { z } from 'zod';

const text = z.string().min(1);
const secret = (length: number) => z.string().min(length);
const webhookSecret = z.string().startsWith('whsec_');

const Core = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  DATABASE_URL: z.url(),
  DATABASE_WORKER_URL: z.url(),
  AUTH_JWKS_URL: z.url(),
  AUTH_ISSUER: text,
  AUTH_AUDIENCE: text,
  ASK_ENGINE: z.enum(['pipeline', 'agent']).default('pipeline'),
  CHANNEL_LINK_SECRET: secret(32).optional(),
});

// Optional features: each is on when all of its variables are set, off when none are.

const Telegram = z.object({
  TELEGRAM_BOT_USERNAME: z.string().regex(/^\w+$/),
  TELEGRAM_WEBHOOK_SECRET: secret(16),
});

const Email = z.object({
  EMAIL_DOMAIN: text,
  EMAIL_INBOUND_SECRET: secret(16),
  EMAIL_AUTHSERV_ID: text,
});

const Resend = z.object({
  RESEND_WEBHOOK_SECRET: webhookSecret,
});

const Meetings = z.object({
  RECALL_API_KEY: text,
  RECALL_REGION: z.string().regex(/^[a-z]+-[a-z]+-\d$/),
  RECALL_WEBHOOK_SECRET: webhookSecret,
  VOICE_PAGE_URL: z.url({ protocol: /^https$/ }),
  VOICE_REALTIME_URL: z.url({ protocol: /^wss$/ }),
  VOICE_SESSION_SECRET: secret(32),
});

const Calendar = z.object({
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  GOOGLE_REDIRECT_URL: z.url({ protocol: /^https?$/ }),
  CALENDAR_TOKEN_KEY: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes, base64'),
});

const CHANNELS = [Telegram, Email, Resend];
const FEATURES = [...CHANNELS, Meetings, Calendar];

const ApiEnv = z
  .object({
    ...Core.shape,
    ...Telegram.partial().shape,
    ...Email.partial().shape,
    ...Resend.partial().shape,
    ...Meetings.partial().shape,
    ...Calendar.partial().shape,
  })
  .superRefine((env, ctx) => {
    const set = new Set(Object.keys(env));
    const namesOf = (feature: z.ZodObject) => Object.keys(feature.shape);
    const isOn = (feature: z.ZodObject) => namesOf(feature).some((name) => set.has(name));

    const required = FEATURES.filter(isOn).flatMap(namesOf);
    if (CHANNELS.some(isOn)) required.push('CHANNEL_LINK_SECRET');
    for (const name of required.filter((name) => !set.has(name))) {
      ctx.addIssue({ code: 'custom', path: [name], message: 'required' });
    }
  });
export type ApiEnv = z.infer<typeof ApiEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readApiEnv(source: NodeJS.ProcessEnv): ApiEnv {
  // .env.example leaves unused variables empty: that means not set.
  const filled = Object.entries(source).filter(([, value]) => value !== undefined && value !== '');
  const parsed = ApiEnv.safeParse(Object.fromEntries(filled));
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
