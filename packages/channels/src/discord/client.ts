import { type HttpOptions, jsonOf, request } from '@eara/connect';
import { type ChatLine, EaraError } from '@eara/core';
import { z } from 'zod';
import { splitText } from '../common/formatters.ts';
import { DiscordUser, nameOf, readableText } from './text.ts';

// Discord's REST API, as the bot. The token is in the Authorization header, and no
// error raised here carries it, the response or the text.

/** Writing as the bot. */
export interface DiscordClient {
  /** Sends it (in parts when long). Gives the last part's message id, or null when Discord didn't say. */
  send(channelId: string, text: string): Promise<string | null>;
  /** The direct message channel with this user. */
  openDm(userId: string): Promise<string>;
  /** The latest messages before `before` (a message id), oldest first. */
  history(channelId: string, query: { before: string; limit: number }): Promise<ChatLine[]>;
}

const API = 'https://discord.com/api/v10';
/** Discord refuses a longer message. */
const MAX_LENGTH = 2000;
/** A preview would open the link before anyone chose to, and tell its site what is in it. */
const NO_PREVIEWS = 1 << 2;

const Channel = z.object({ id: z.string().min(1) });
const SentMessage = z.object({ id: z.string().min(1) });
const Messages = z.array(
  z.object({
    content: z.string(),
    timestamp: z.iso.datetime({ offset: true }),
    author: DiscordUser,
    mentions: z.array(DiscordUser).default([]),
  }),
);

export function createDiscordClient(options: HttpOptions & { token: string }): DiscordClient {
  const call = (path: string, body: object) =>
    request(options, `${API}${path}`, {
      method: 'POST',
      headers: { authorization: `Bot ${options.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const read = (path: string) =>
    request(options, `${API}${path}`, {
      method: 'GET',
      headers: { authorization: `Bot ${options.token}` },
    });

  let ownId: string | null = null;
  /** The bot's own user id, asked for once. */
  const findOwnId = async (): Promise<string> => {
    if (ownId !== null) return ownId;
    const response = await read('/users/@me');
    const self = response?.ok ? DiscordUser.safeParse(await jsonOf(response)) : null;
    if (!self?.success) throw new EaraError('channel_unavailable', 'Discord named no bot');
    ownId = self.data.id;
    return ownId;
  };

  return {
    send: async (channelId, text) => {
      let last: string | null = null;
      for (const part of splitText(text, MAX_LENGTH)) {
        const response = await call(`/channels/${channelId}/messages`, {
          content: part,
          // Never pings anyone, whatever the answer quotes.
          allowed_mentions: { parse: [] },
          flags: NO_PREVIEWS,
        });
        if (!response?.ok) {
          throw new EaraError('channel_unavailable', 'Discord did not accept the message');
        }
        const sent = SentMessage.safeParse(await jsonOf(response));
        last = sent.success ? sent.data.id : null;
      }
      return last;
    },
    history: async (channelId, { before, limit }) => {
      const query = new URLSearchParams({ before, limit: String(limit) });
      const response = await read(`/channels/${channelId}/messages?${query}`);
      const messages = response?.ok ? Messages.safeParse(await jsonOf(response)) : null;
      if (!messages?.success) throw new EaraError('channel_unavailable', 'Discord listed nothing');

      const eara = { id: await findOwnId(), name: 'you' };
      const speakerOf = (author: DiscordUser) => {
        if (author.id === eara.id) return 'You (the assistant)';
        return author.bot ? 'A bot' : nameOf(author);
      };
      // Discord lists newest first.
      return messages.data
        .filter((message) => message.content !== '')
        .map((message) => ({
          speaker: speakerOf(message.author),
          text: readableText(message.content, message.mentions, eara),
          at: new Date(message.timestamp),
        }))
        .toReversed();
    },
    openDm: async (userId) => {
      const response = await call('/users/@me/channels', { recipient_id: userId });
      const channel = response?.ok ? Channel.safeParse(await jsonOf(response)) : null;
      if (!channel?.success) throw new EaraError('channel_unavailable', 'Discord opened no DM');
      return channel.data.id;
    },
  };
}
