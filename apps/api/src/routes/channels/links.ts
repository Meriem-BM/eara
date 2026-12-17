import type { Clock, ConnectionDirectory, JobQueue } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import type { ScopeEnv } from '../../common/types/context.ts';
import type { AssistantMailDeps } from '../webhooks/resend.ts';
import { type EmailConfig, emailAddress } from './email.ts';
import { type TelegramConfig, telegramLink } from './telegram.ts';

export interface ChannelDeps {
  connections: ConnectionDirectory;
  linkSecret: string;
  clock: Clock;
  /** Where replies are queued, for the worker to send. */
  jobs: JobQueue;
  telegram: TelegramConfig | null;
  email: EmailConfig | null;
  /** The assistant's own address, received and sent through Resend. */
  resend: AssistantMailDeps | null;
}

/** Signed-in routes that hand a member a way to connect a channel. */
export function channelLinks(deps: ChannelDeps, write: MemoryWriter): Hono<ScopeEnv> {
  const app = new Hono<ScopeEnv>();
  const { telegram, email } = deps;
  if (telegram !== null) app.route('/', telegramLink(telegram, deps));
  if (email !== null) app.route('/', emailAddress(email, write));
  return app;
}
