import { allOrNone, type EnvSource, readEnv, services } from '@eara/config';
import { z } from 'zod';

const positive = z.coerce.number().int().positive();

const Core = z.object({
  /** Where the web app is. Google, GitHub and Slack send people back there. */
  APP_URL: z.url({ protocol: /^https?$/ }),
  DATABASE_URL: z.url(),
  DATABASE_WORKER_URL: z.url(),
  // A chat is processed once it has been quiet this long, or this many messages wait.
  CHAT_QUIET_MS: positive.default(600_000),
  CHAT_MAX_BATCH: positive.default(30),
  // What a company may turn into memory a day. The rest waits for the next.
  DAILY_MESSAGES_PER_COMPANY: positive.default(2_000),
  /** The chat that is told when something is wrong. Without it, trouble is only logged. */
  ALERT_TELEGRAM_CHAT_ID: z
    .string()
    .regex(/^-?\d+$/)
    .optional(),
  ALERT_DAILY_COST_USD: z.coerce.number().positive().default(5),
  WORKER_POLL_MS: positive.default(30_000),
  /** Checks the codes members link Discord with. The API signs them with the same. */
  CHANNEL_LINK_SECRET: z.string().min(32).optional(),
});

const {
  TelegramBot,
  Resend,
  AssistantEmail,
  Contact,
  Clerk,
  Recall,
  VoicePage,
  GoogleCalendar,
  Github,
  Tavily,
  SlackBot,
  DiscordBot,
  Langfuse,
  Tracing,
} = services;

/** Eara's mail: the Resend key, and the one address it reads and answers. */
const Mail = Resend.extend(AssistantEmail.shape);

const WorkerEnv = z
  .object({
    ...Core.shape,
    ...services.QuestionLimits.shape,
    ...services.WebLimits.shape,
    ...services.MeetingLimits.shape,
    ...TelegramBot.partial().shape,
    ...Mail.partial().shape,
    ...Contact.partial().shape,
    ...Clerk.partial().shape,
    ...Recall.partial().shape,
    ...VoicePage.partial().shape,
    ...GoogleCalendar.partial().shape,
    ...Github.partial().shape,
    ...Tavily.partial().shape,
    ...SlackBot.partial().shape,
    ...DiscordBot.partial().shape,
    ...Langfuse.partial().shape,
    ...Tracing.shape,
  })
  .superRefine(
    allOrNone([
      TelegramBot,
      Mail,
      Contact,
      Recall,
      VoicePage,
      GoogleCalendar,
      Github,
      SlackBot,
      DiscordBot,
      Langfuse,
    ]),
  )
  .superRefine((env, ctx) => {
    if (env.ALERT_TELEGRAM_CHAT_ID !== undefined && env.TELEGRAM_BOT_TOKEN === undefined) {
      ctx.addIssue({ code: 'custom', path: ['TELEGRAM_BOT_TOKEN'], message: 'required' });
    }
    if (env.DISCORD_BOT_TOKEN !== undefined && env.CHANNEL_LINK_SECRET === undefined) {
      ctx.addIssue({ code: 'custom', path: ['CHANNEL_LINK_SECRET'], message: 'required' });
    }
  });
export type WorkerEnv = z.infer<typeof WorkerEnv>;

export const readWorkerEnv = (source: EnvSource): WorkerEnv => readEnv(WorkerEnv, source);
