import { z } from 'zod';

const text = z.string().min(1);
const positive = z.coerce.number().int().positive();

const Core = z.object({
  DATABASE_URL: z.url(),
  DATABASE_WORKER_URL: z.url(),
  ASK_ENGINE: z.enum(['pipeline', 'agent']).default('pipeline'),
  // A chat is processed once it has been quiet this long, or this many messages wait.
  CHAT_QUIET_MS: positive.default(600_000),
  CHAT_MAX_BATCH: positive.default(30),
  WORKER_POLL_MS: positive.default(30_000),
  WORKER_JOB_POLL_MS: positive.default(2_000),
});

// Optional features: each is on when all of its variables are set, off when none are.

const Telegram = z.object({
  TELEGRAM_BOT_TOKEN: text,
});

const Resend = z.object({
  RESEND_API_KEY: z.string().startsWith('re_'),
});

const Recall = z.object({
  RECALL_API_KEY: text,
  RECALL_REGION: z.string().regex(/^[a-z]+-[a-z]+-\d$/),
});

const Voice = z.object({
  VOICE_PAGE_URL: z.url({ protocol: /^https$/ }),
  VOICE_REALTIME_URL: z.url({ protocol: /^wss$/ }),
  VOICE_SESSION_SECRET: z.string().min(32),
});

const Calendar = z.object({
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  GOOGLE_REDIRECT_URL: z.url({ protocol: /^https?$/ }),
  CALENDAR_TOKEN_KEY: z
    .string()
    .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes, base64'),
});

const FEATURES = [Telegram, Resend, Recall, Voice, Calendar];

const WorkerEnv = z
  .object({
    ...Core.shape,
    ...Telegram.partial().shape,
    ...Resend.partial().shape,
    ...Recall.partial().shape,
    ...Voice.partial().shape,
    ...Calendar.partial().shape,
  })
  .superRefine((env, ctx) => {
    const set = new Set(Object.keys(env));
    const namesOf = (feature: z.ZodObject) => Object.keys(feature.shape);
    const isOn = (feature: z.ZodObject) => namesOf(feature).some((name) => set.has(name));

    const required = FEATURES.filter(isOn).flatMap(namesOf);
    for (const name of required.filter((name) => !set.has(name))) {
      ctx.addIssue({ code: 'custom', path: [name], message: 'required' });
    }
  });
export type WorkerEnv = z.infer<typeof WorkerEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readWorkerEnv(source: NodeJS.ProcessEnv): WorkerEnv {
  // .env.example leaves unused variables empty: that means not set.
  const filled = Object.entries(source).filter(([, value]) => value !== undefined && value !== '');
  const parsed = WorkerEnv.safeParse(Object.fromEntries(filled));
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
