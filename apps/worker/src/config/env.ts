import { z } from 'zod';

/** An empty value (a blank line in .env) means unset. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const WorkerEnv = z
  .object({
    DATABASE_URL: z.url(),
    DATABASE_WORKER_URL: z.url(),
    /** A chat is processed once it has been quiet this long. */
    CHAT_QUIET_MS: z.coerce.number().int().positive().default(600_000),
    /** ...or once this many messages wait. */
    CHAT_MAX_BATCH: z.coerce.number().int().positive().default(30),
    WORKER_POLL_MS: z.coerce.number().int().positive().default(30_000),
    /** How often queued work (replies, meetings, briefings) is looked for. */
    WORKER_JOB_POLL_MS: z.coerce.number().int().positive().default(2_000),
    /** Who answers: ask's fixed pipeline, or the agent loop; the API reads the same. */
    ASK_ENGINE: z.enum(['pipeline', 'agent']).default('pipeline'),
    /** Telegram replies and daily briefings: none are sent without the bot's token. */
    TELEGRAM_BOT_TOKEN: optional(z.string().min(1)),
    /** The assistant's email: read and answered through Resend. */
    RESEND_API_KEY: optional(z.string().startsWith('re_')),
    /** Finished meetings: their transcripts are fetched from Recall. */
    RECALL_API_KEY: optional(z.string().min(1)),
    RECALL_REGION: optional(z.string().regex(/^[a-z]+-[a-z]+-\d$/)),
    /** Meetings the assistant is invited to: the bot opens the voice worker's page. */
    VOICE_PAGE_URL: optional(z.url({ protocol: /^https$/ })),
    VOICE_REALTIME_URL: optional(z.url({ protocol: /^wss$/ })),
    VOICE_SESSION_SECRET: optional(z.string().min(32)),
    /** Members' Google Calendars, for briefings: the API's OAuth client and sealing key. */
    GOOGLE_CLIENT_ID: optional(z.string().min(1)),
    GOOGLE_CLIENT_SECRET: optional(z.string().min(1)),
    GOOGLE_REDIRECT_URL: optional(z.url({ protocol: /^https?$/ })),
    CALENDAR_TOKEN_KEY: optional(
      z
        .string()
        .refine((value) => Buffer.from(value, 'base64').length === 32, 'must be 32 bytes, base64'),
    ),
  })
  .superRefine((env, ctx) => {
    // Recall needs both, or neither.
    if ((env.RECALL_API_KEY === undefined) !== (env.RECALL_REGION === undefined)) {
      const missing = env.RECALL_API_KEY === undefined ? 'RECALL_API_KEY' : 'RECALL_REGION';
      ctx.addIssue({ code: 'custom', path: [missing], message: 'required' });
    }
    // Voice and calendar settings each come together, or not at all.
    const groups = [
      ['VOICE_PAGE_URL', 'VOICE_REALTIME_URL', 'VOICE_SESSION_SECRET'],
      ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URL', 'CALENDAR_TOKEN_KEY'],
    ] as const;
    for (const group of groups) {
      const absent = group.filter((name) => env[name] === undefined);
      if (absent.length > 0 && absent.length < group.length) {
        for (const name of absent)
          ctx.addIssue({ code: 'custom', path: [name], message: 'required' });
      }
    }
  });
export type WorkerEnv = z.infer<typeof WorkerEnv>;

/** Parsed once at startup. Errors name the variables, never their values. */
export function readWorkerEnv(source: NodeJS.ProcessEnv): WorkerEnv {
  const parsed = WorkerEnv.safeParse(source);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Missing or invalid env: ${names}`);
  }
  return parsed.data;
}
