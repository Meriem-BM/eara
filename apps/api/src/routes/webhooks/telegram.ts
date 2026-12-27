import {
  createInterviewStore,
  createTelegramBot,
  TelegramUpdate,
  telegramReaction,
} from '@eara/channels';
import { logInfo } from '@eara/config';
import {
  type AssistantStore,
  EaraError,
  type ReplyReactionJob,
  type TelegramReplyJob,
} from '@eara/core';
import type { MemoryWriter } from '@eara/memory';
import { Hono } from 'hono';
import type { ChannelDeps, TelegramConfig } from '../../common/types/app.ts';
import { secretMatches } from '../../validation/webhook.ts';

type TelegramJob =
  | { kind: 'reply_reaction'; payload: ReplyReactionJob }
  | { kind: 'telegram_reply'; payload: TelegramReplyJob };

/** Telegram's updates: no sign-in, a shared secret. */
export function telegramWebhook(
  telegram: TelegramConfig,
  deps: Pick<ChannelDeps, 'linkSecret' | 'clock' | 'connections' | 'jobs'>,
  write: MemoryWriter,
  assistants: AssistantStore,
): Hono {
  const bot = createTelegramBot({
    botUsername: telegram.botUsername,
    channelsUrl: telegram.channelsUrl,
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

    // An update delivered again is queued once.
    const enqueue = (job: TelegramJob) =>
      deps.jobs.enqueue(
        {
          ...job,
          dedupeKey: `${telegram.botUsername}:${update.data.update_id}`,
          workspaceId: null,
        },
        deps.clock.now(),
      );

    const reaction = telegramReaction(update.data);
    if (reaction !== null) {
      const queued = await enqueue({ kind: 'reply_reaction', payload: reaction });
      logInfo('telegram reaction', { queued });
      return c.json({ ok: true });
    }

    const { reply, stored } = await bot.handle(update.data);
    const queued = reply && (await enqueue({ kind: 'telegram_reply', payload: reply }));
    logInfo('telegram update', { stored, reply: queued ?? 'none' });
    return c.json({ ok: true });
  });
}
