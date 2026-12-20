import { allOrNone, type EnvSource, readEnv, services } from '@eara/config';
import { z } from 'zod';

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
  /** Checks the codes members link Discord with; the API signs them with the same. */
  CHANNEL_LINK_SECRET: z.string().min(32).optional(),
});

const {
  TelegramBot,
  Resend,
  AssistantEmail,
  Recall,
  VoicePage,
  GoogleCalendar,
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
    ...TelegramBot.partial().shape,
    ...Mail.partial().shape,
    ...Recall.partial().shape,
    ...VoicePage.partial().shape,
    ...GoogleCalendar.partial().shape,
    ...SlackBot.partial().shape,
    ...DiscordBot.partial().shape,
    ...Langfuse.partial().shape,
    ...Tracing.shape,
  })
  .superRefine(
    allOrNone([
      TelegramBot,
      Mail,
      Recall,
      VoicePage,
      GoogleCalendar,
      SlackBot,
      DiscordBot,
      Langfuse,
    ]),
  )
  .superRefine((env, ctx) => {
    if (env.DISCORD_BOT_TOKEN !== undefined && env.CHANNEL_LINK_SECRET === undefined) {
      ctx.addIssue({ code: 'custom', path: ['CHANNEL_LINK_SECRET'], message: 'required' });
    }
  });
export type WorkerEnv = z.infer<typeof WorkerEnv>;

export const readWorkerEnv = (source: EnvSource): WorkerEnv => readEnv(WorkerEnv, source);
