import {
  type Answer,
  type Clock,
  type Connection,
  type ConnectionDirectory,
  EaraError,
  type InboundMessage,
  type Scope,
} from '@eara/core';
import type { TelegramClient } from './client.ts';
import { verifyLinkCode } from './link-code.ts';
import { classifyUpdate, type TelegramChat, type TelegramEvent } from './route-update.ts';
import type { TelegramUpdate } from './update.ts';

/** What the bot needs from memory, passed in so this package never depends on it. */
export interface TelegramBotDeps {
  botUsername: string;
  linkSecret: string;
  clock: Clock;
  client: TelegramClient;
  connections: ConnectionDirectory;
  link(
    scope: Scope,
    request: {
      channel: 'telegram';
      externalRef: string;
      identity: { kind: 'telegram'; value: string };
    },
  ): Promise<unknown>;
  buffer(connection: Connection, message: InboundMessage): Promise<'buffered' | 'duplicate'>;
  ask(scope: Scope, question: string): Promise<Answer>;
}

export interface Handled {
  stored: 'buffered' | 'duplicate' | 'ignored';
  /** A reply to send after Telegram got its 200; null when there is nothing to say. */
  reply: (() => Promise<void>) | null;
}

export const REPLIES = {
  linkedPrivate:
    'Linked. What you send me here is remembered for you only. Ask with /ask, e.g. /ask what did I promise Ana?',
  linkedGroup:
    'Linked this group to Eara. I only see commands and messages that mention me, unless you make me an admin.',
  badCode: 'That link has expired or is not valid. Get a new one from Eara.',
  takenAccount: "This link can't be used with this Telegram account.",
  notLinked: 'This chat is not linked to Eara yet. Open the link from Eara to connect it.',
  askPrivately: 'Ask me in a private chat, so the answer stays yours.',
  askHow: 'Ask like this: /ask when is the offsite?',
  help: 'I remember what is said here and answer with /ask <question>. To connect, open the link from Eara.',
  dontKnow: "I don't know: nothing I can see answers that.",
} as const;

/**
 * Stores now what must not be lost (Telegram retries until it gets a 200, so a
 * failure here is retried), and leaves anything slow, like replies, for later.
 */
export function createTelegramBot(deps: TelegramBotDeps) {
  const reply = (chat: TelegramChat, text: string) => () => deps.client.sendMessage(chat.id, text);

  async function command(event: Extract<TelegramEvent, { kind: 'command' }>): Promise<void> {
    const { chat } = event;
    if (event.name === 'help' || (event.name === 'start' && event.arg === '')) {
      return reply(chat, REPLIES.help)();
    }
    if (event.name === 'start' || event.name === 'link') {
      const subject = verifyLinkCode(event.arg, deps.linkSecret, deps.clock.now());
      if (subject === null) return reply(chat, REPLIES.badCode)();
      const handle = event.from.handles[0];
      if (handle === undefined) return reply(chat, REPLIES.badCode)();
      try {
        await deps.link(subject, {
          channel: 'telegram',
          externalRef: chat.id,
          identity: { kind: 'telegram', value: handle.value },
        });
      } catch (error) {
        // Only the expected refusal gets an answer; anything else is a real failure.
        if (error instanceof EaraError && error.code === 'conflict') {
          return reply(chat, REPLIES.takenAccount)();
        }
        throw error;
      }
      return reply(chat, chat.private ? REPLIES.linkedPrivate : REPLIES.linkedGroup)();
    }
    // ask. Only in a 1:1 chat: an answer draws on all the asker may see, and in a
    // group everyone would read it.
    if (!chat.private) return reply(chat, REPLIES.askPrivately)();
    if (event.arg === '') return reply(chat, REPLIES.askHow)();
    const connection = await deps.connections.findConnection('telegram', chat.id);
    if (connection === null) return reply(chat, REPLIES.notLinked)();
    const answer = await deps.ask(
      { workspaceId: connection.workspaceId, personId: connection.ownerId },
      event.arg,
    );
    return reply(chat, formatAnswer(answer))();
  }

  return {
    handle: async (update: TelegramUpdate): Promise<Handled> => {
      const event = classifyUpdate(update, deps.botUsername);
      if (event.kind === 'ignore') return { stored: 'ignored', reply: null };
      if (event.kind === 'command') return { stored: 'ignored', reply: () => command(event) };

      const connection = await deps.connections.findConnection('telegram', event.chat.id);
      if (connection === null) return { stored: 'ignored', reply: null };
      const stored = await deps.buffer(connection, {
        channel: 'telegram',
        threadExternalId: event.threadExternalId,
        title: event.title,
        // 1:1: the sender alone. A group shows only who writes, so its audience grows.
        audience: [event.from],
        ...(event.chat.private ? {} : { keepEarlierAudience: true }),
        message: event.message,
      });
      return { stored, reply: null };
    },
  };
}

/** The answer, then each source on its own line: where and when it was said. */
export function formatAnswer(answer: Answer): string {
  if (answer.abstained) return REPLIES.dontKnow;
  const sources = answer.citations.map((citation, index) => {
    const { threadTitle, occurredAt, speaker } = citation.source;
    const where = [threadTitle ?? 'Untitled', occurredAt.toISOString().slice(0, 10), speaker]
      .filter((part) => part !== null)
      .join(', ');
    return `${index + 1}. ${where}: "${citation.quote}"`;
  });
  return sources.length === 0
    ? answer.answer
    : `${answer.answer}\n\nSources:\n${sources.join('\n')}`;
}
