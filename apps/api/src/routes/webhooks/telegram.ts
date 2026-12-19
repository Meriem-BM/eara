import {
  createInterviewStore,
  createTelegramBot,
  TelegramUpdate,
  telegramReaction,
} from '@eara/channels';
import { logInfo } from '@eara/config';
import {
  type AssistantStore,
  type Clock,
  type ConnectionDirectory,
  EaraError,
  type JobQueue,
} from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import { secretMatches } from '../../common/utils/secret.ts';
import type { TelegramConfig } from '../channels/telegram.ts';

/** Telegram's updates: no sign-in, a shared secret. */
export function telegramWebhook(
  telegram: TelegramConfig,
  deps: { linkSecret: string; clock: Clock; connections: ConnectionDirectory; jobs: JobQueue },
  write: MemoryWriter,
  assistants: AssistantStore,
): Hono {
  const bot = createTelegramBot({
    botUsername: telegram.botUsername,
    linkSecret: deps.linkSecret,
    clock: deps.clock,
    connections: deps.connections,
    link: (scope, request) => write.linkChannel(scope, request),
    buffer: (connection, message) => write.bufferMessage(connection, message),
    interview: createInterviewStore(assistants),
  });
  return new Hono().post('/channels/telegram/webhook', async (c) => {
    if (!secretMatches(c.req.header('x-telegram-bot-api-secret-token'), telegram.webhookSecret)) {
      throw new EaraError('unauthenticated', 'Unknown sender');
    }
    // An update we can't read is answered 200 anyway, or Telegram retries it forever.
    const update = TelegramUpdate.safeParse(await c.req.json().catch(() => null));
    if (!update.success) return c.json({ ok: true });
    const reaction = telegramReaction(update.data);
    if (reaction !== null) {
      const queued = await deps.jobs.enqueue(
        {
          kind: 'reply_reaction',
          dedupeKey: `${telegram.botUsername}:${update.data.update_id}`,
          workspaceId: null,
          payload: reaction,
        },
        deps.clock.now(),
      );
      logInfo('telegram reaction', { queued });
      return c.json({ ok: true });
    }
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
