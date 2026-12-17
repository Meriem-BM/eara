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
});

const { TelegramBot, Resend, Recall, VoicePage, GoogleCalendar } = services;

const WorkerEnv = z
  .object({
    ...Core.shape,
    ...TelegramBot.partial().shape,
    ...Resend.partial().shape,
    ...Recall.partial().shape,
    ...VoicePage.partial().shape,
    ...GoogleCalendar.partial().shape,
  })
  .superRefine(allOrNone([TelegramBot, Resend, Recall, VoicePage, GoogleCalendar]));
export type WorkerEnv = z.infer<typeof WorkerEnv>;

export const readWorkerEnv = (source: EnvSource): WorkerEnv => readEnv(WorkerEnv, source);
