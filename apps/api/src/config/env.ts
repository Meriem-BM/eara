import { allOrNone, type EnvSource, readEnv, services } from '@eara/config';
import { z } from 'zod';

const text = z.string().min(1);

const Core = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  /** Where the web app is. Google, GitHub and Slack send people back there. */
  APP_URL: z.url({ protocol: /^https?$/ }),
  DATABASE_URL: z.url(),
  DATABASE_WORKER_URL: z.url(),
  AUTH_JWKS_URL: z.url(),
  AUTH_ISSUER: text,
  AUTH_AUDIENCE: text,
  CHANNEL_LINK_SECRET: z.string().min(32).optional(),
});

const {
  TelegramWebhook,
  AssistantEmail,
  ResendWebhook,
  GoogleCalendar,
  Github,
  Tavily,
  SlackApp,
  DiscordApp,
  Langfuse,
  Tracing,
} = services;
const Channels = z.object({
  ...TelegramWebhook.shape,
  ...DiscordApp.shape,
  ...ResendWebhook.shape,
});
/** A bot it sends must reach the voice page, and its transcript must come back. */
const Meetings = z.object({
  ...services.Recall.shape,
  ...services.RecallWebhook.shape,
  ...services.VoicePage.shape,
});

const ApiEnv = z
  .object({
    ...Core.shape,
    ...services.QuestionLimits.shape,
    ...services.WebLimits.shape,
    ...services.MeetingLimits.shape,
    ...Channels.partial().shape,
    ...AssistantEmail.partial().shape,
    ...Meetings.partial().shape,
    ...GoogleCalendar.partial().shape,
    ...Github.partial().shape,
    ...Tavily.partial().shape,
    ...SlackApp.partial().shape,
    ...Langfuse.partial().shape,
    ...Tracing.shape,
  })
  .superRefine(
    allOrNone([
      TelegramWebhook,
      ResendWebhook,
      Meetings,
      GoogleCalendar,
      Github,
      SlackApp,
      Langfuse,
    ]),
  )
  .superRefine((env, ctx) => {
    const anyChannel = Object.keys(Channels.shape).some((name) => name in env);
    if (anyChannel && env.CHANNEL_LINK_SECRET === undefined) {
      ctx.addIssue({ code: 'custom', path: ['CHANNEL_LINK_SECRET'], message: 'required' });
    }
  });
export type ApiEnv = z.infer<typeof ApiEnv>;

export const readApiEnv = (source: EnvSource): ApiEnv => readEnv(ApiEnv, source);
