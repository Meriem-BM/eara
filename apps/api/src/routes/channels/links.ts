import type { Clock, ConnectionDirectory, JobQueue } from '@eara/core';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';
import type { AssistantMailDeps } from '../webhooks/resend.ts';
import { type DiscordConfig, discordLink } from './discord.ts';
import { type TelegramConfig, telegramLink } from './telegram.ts';

export interface ChannelDeps {
  connections: ConnectionDirectory;
  linkSecret: string;
  clock: Clock;
  /** Where replies are queued, for the worker to send. */
  jobs: JobQueue;
  telegram: TelegramConfig | null;
  discord: DiscordConfig | null;
  /** The assistant's own address, received and sent through Resend. */
  resend: AssistantMailDeps | null;
}

/** Signed-in routes that hand a member a way to connect a channel. */
export function channelLinks(deps: ChannelDeps): Hono<ScopeEnv> {
  const app = new Hono<ScopeEnv>();
  if (deps.telegram !== null) app.route('/', telegramLink(deps.telegram, deps));
  if (deps.discord !== null) app.route('/', discordLink(deps.discord, deps));
  return app;
}
