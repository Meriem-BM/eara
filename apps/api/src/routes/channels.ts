import {
  addressFor,
  createEmailInbox,
  createTelegramBot,
  hashToken,
  newAddressToken,
  signLinkCode,
  TelegramUpdate,
} from '@eara/channels';
import type { AssistantStore, Clock, ConnectionDirectory, JobQueue } from '@eara/core';
import { EaraError } from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { ScopeEnv } from '../auth/scope.ts';
import { secretMatches } from '../auth/secret.ts';
import { logInfo } from '../common/log.ts';
import { type AssistantMailDeps, assistantMailWebhook } from './assistant-mail.ts';
import { interviewOf } from './interview.ts';

export interface ChannelDeps {
  connections: ConnectionDirectory;
  linkSecret: string;
  clock: Clock;
  /** Where replies are queued, for the worker to send. */
  jobs: JobQueue;
  telegram: { botUsername: string; webhookSecret: string } | null;
  email: { domain: string; inboundSecret: string; authservId: string } | null;
  /** The assistant's own address, received and sent through Resend. */
  resend: AssistantMailDeps | null;
}

const MAX_EMAIL_BYTES = 10 * 1024 * 1024;

/** Webhooks from Telegram and the inbound mail service: no sign-in, a shared secret each. */
export function channelWebhooks(
  deps: ChannelDeps,
  write: MemoryWriter,
  assistants: AssistantStore,
): Hono {
  const app = new Hono();
  const { telegram, email } = deps;

  if (telegram !== null) {
    const bot = createTelegramBot({
      botUsername: telegram.botUsername,
      linkSecret: deps.linkSecret,
      clock: deps.clock,
      connections: deps.connections,
      link: (scope, request) => write.linkChannel(scope, request),
      buffer: (connection, message) => write.bufferMessage(connection, message),
      interview: interviewOf(assistants),
    });
    app.post('/channels/telegram/webhook', async (c) => {
      if (!secretMatches(c.req.header('x-telegram-bot-api-secret-token'), telegram.webhookSecret)) {
        throw new EaraError('unauthenticated', 'Unknown sender');
      }
      // An update we can't read is answered 200 anyway, or Telegram retries it forever.
      const update = TelegramUpdate.safeParse(await c.req.json().catch(() => null));
      if (!update.success) return c.json({ ok: true });
      const handled = await bot.handle(update.data);
      // A redelivered update queues its reply once.
      const queued =
        handled.reply === null
          ? null
          : await deps.jobs.enqueue(
              {
                kind: 'telegram_reply',
                dedupeKey: `${telegram.botUsername}:${update.data.update_id}`,
                workspaceId: null,
                payload: handled.reply,
              },
              deps.clock.now(),
            );
      logInfo('telegram update', { stored: handled.stored, reply: queued ?? 'none' });
      return c.json({ ok: true });
    });
  }

  if (email !== null) {
    const inbox = createEmailInbox({
      ourDomain: email.domain,
      authservId: email.authservId,
      connections: deps.connections,
      buffer: (connection, message) => write.bufferMessage(connection, message),
    });
    app.post(
      '/channels/email/inbound',
      bodyLimit({
        maxSize: MAX_EMAIL_BYTES,
        onError: (c) =>
          c.json({ error: { code: 'invalid_input', message: 'Email too large' } }, 413),
      }),
      async (c) => {
        if (!secretMatches(c.req.header('x-inbound-secret'), email.inboundSecret)) {
          throw new EaraError('unauthenticated', 'Unknown sender');
        }
        const recipient = c.req.header('x-envelope-to');
        if (recipient === undefined)
          throw new EaraError('invalid_input', 'x-envelope-to is required');
        const stored = await inbox.receive(Buffer.from(await c.req.arrayBuffer()), recipient);
        logInfo('email received', { stored });
        return c.json({ ok: true });
      },
    );
  }

  if (deps.resend !== null) app.route('/', assistantMailWebhook(deps.resend, deps));
  return app;
}

/** Signed-in routes that hand a member a way to connect a channel. */
export function channelLinks(deps: ChannelDeps, write: MemoryWriter): Hono<ScopeEnv> {
  const app = new Hono<ScopeEnv>();
  const { telegram, email } = deps;
  if (telegram !== null) {
    app.post('/channels/telegram/link', (c) => {
      const code = signLinkCode(c.get('scope'), deps.linkSecret, deps.clock.now());
      return c.json({
        url: `https://t.me/${telegram.botUsername}?start=${code}`,
        groupUrl: `https://t.me/${telegram.botUsername}?startgroup=${code}`,
      });
    });
  }
  if (email !== null) {
    app.post('/channels/email/address', async (c) => {
      const token = newAddressToken();
      await write.linkChannel(c.get('scope'), { channel: 'email', externalRef: hashToken(token) });
      // Shown once: only the hash is kept.
      return c.json({ address: addressFor(token, email.domain) });
    });
  }
  return app;
}
