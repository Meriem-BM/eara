import type { AssistantStore } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import type { ChannelDeps } from '../channels/channels.ts';
import { emailWebhook } from './email.ts';
import { assistantMailWebhook } from './resend.ts';
import { telegramWebhook } from './telegram.ts';

/** The webhooks of the channels that are set up: no sign-in, a secret each. */
export function channelWebhooks(
  deps: ChannelDeps,
  write: MemoryWriter,
  assistants: AssistantStore,
): Hono {
  const app = new Hono();
  const { telegram, email, resend } = deps;
  if (telegram !== null) app.route('/', telegramWebhook(telegram, deps, write, assistants));
  if (email !== null) app.route('/', emailWebhook(email, deps, write));
  if (resend !== null) app.route('/', assistantMailWebhook(resend, deps));
  return app;
}
