import { EaraError } from '@eara/core';
import { z } from 'zod';
import type { DiscordClient } from '../common/types/discord.ts';
import type { HttpOptions } from '../common/types/http.ts';
import { jsonOf, request } from '../common/utils/http.ts';
import { splitText } from '../common/utils/split-text.ts';

// Discord's REST API, as the bot. The token is in the Authorization header; no
// error raised here carries it, the response or the text.

const API = 'https://discord.com/api/v10';
/** Discord refuses a longer message. */
const MAX_LENGTH = 2000;

const Channel = z.object({ id: z.string().min(1) });
const SentMessage = z.object({ id: z.string().min(1) });
const Messages = z.array(
  z.object({
    content: z.string(),
    timestamp: z.iso.datetime({ offset: true }),
    author: z.object({
      username: z.string(),
      global_name: z.string().nullish(),
      bot: z.boolean().optional(),
    }),
  }),
);

export function createDiscordClient(options: HttpOptions & { token: string }): DiscordClient {
  const call = (path: string, body: object) =>
    request(options, `${API}${path}`, {
      method: 'POST',
      headers: { authorization: `Bot ${options.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  return {
    send: async (channelId, text) => {
      let last: string | null = null;
      for (const part of splitText(text, MAX_LENGTH)) {
        const response = await call(`/channels/${channelId}/messages`, {
          content: part,
          // Never pings anyone, whatever the answer quotes.
          allowed_mentions: { parse: [] },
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
      const response = await request(options, `${API}/channels/${channelId}/messages?${query}`, {
        method: 'GET',
        headers: { authorization: `Bot ${options.token}` },
      });
      const messages = response?.ok ? Messages.safeParse(await jsonOf(response)) : null;
      if (!messages?.success) throw new EaraError('channel_unavailable', 'Discord listed nothing');
      // Discord lists newest first.
      return messages.data
        .filter((message) => message.content !== '')
        .map((message) => ({
          speaker: message.author.bot
            ? 'A bot'
            : (message.author.global_name ?? message.author.username),
          text: message.content,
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
