import { type HttpOptions, jsonOf, request } from '@eara/connect';
import { EaraError } from '@eara/core';
import { z } from 'zod';
import { escapedText } from './text.ts';

// Slack's Web API: form-encoded calls, answered 200 with { ok, error } either way.
// Tokens go in the Authorization header, and no error raised here names one.

export interface SlackUser {
  name: string;
  /** Null for a bot, or when Slack doesn't share it. */
  email: string | null;
  bot: boolean;
}

/** A message as Slack lists it. `user` is null for a bot or app that isn't a person. */
export interface SlackLine {
  user: string | null;
  text: string;
  ts: string;
}

/** What Eara does in a Slack, with that Slack's bot token. */
export interface SlackApi {
  user(token: string, userId: string): Promise<SlackUser>;
  channelName(token: string, channel: string): Promise<string | null>;
  /** Everyone in the channel, or null when there are more than `limit`. */
  members(token: string, channel: string, limit: number): Promise<string[] | null>;
  /** The message's ts, its id in the channel, or null when Slack's reply didn't say. */
  post(
    token: string,
    message: { channel: string; text: string; threadTs?: string },
  ): Promise<string | null>;
  /** The direct message channel with this user. */
  openDm(token: string, userId: string): Promise<string>;
  /**
   * The latest messages before `before`, oldest first: the thread's replies when
   * `threadTs` is set, else the channel's own.
   */
  history(
    token: string,
    channel: string,
    query: { before: string; threadTs?: string; limit: number },
  ): Promise<SlackLine[]>;
}

const API = 'https://slack.com/api';

/** As many as Slack recommends asking for at once. */
const PAGE_SIZE = 200;
const MAX_THREAD_PAGES = 10;

const Ok = z.object({ ok: z.boolean() });
const Posted = z.object({ ts: z.string().min(1).optional() });
const UserInfo = z.object({
  user: z.object({
    name: z.string(),
    is_bot: z.boolean().optional(),
    profile: z.object({ real_name: z.string().optional(), email: z.string().optional() }),
  }),
});
const ChannelInfo = z.object({ channel: z.object({ name: z.string().optional() }) });
const Members = z.object({
  members: z.array(z.string()),
  response_metadata: z.object({ next_cursor: z.string().optional() }).optional(),
});
const Opened = z.object({ channel: z.object({ id: z.string().min(1) }) });
const Messages = z.object({
  messages: z.array(
    z.object({ user: z.string().optional(), text: z.string().default(''), ts: z.string() }),
  ),
  response_metadata: z.object({ next_cursor: z.string().optional() }).optional(),
});

export function createSlackApi(http: HttpOptions): SlackApi {
  return {
    user: async (token, userId): Promise<SlackUser> => {
      const { user } = await callSlack(http, 'users.info', { user: userId }, UserInfo, token);
      return {
        name: user.profile.real_name || user.name,
        email: user.profile.email?.toLowerCase() ?? null,
        bot: user.is_bot === true,
      };
    },
    channelName: async (token, channel) => {
      const info = await callSlack(http, 'conversations.info', { channel }, ChannelInfo, token);
      return info.channel.name ?? null;
    },
    members: async (token, channel, limit) => {
      const fields = { channel, limit: String(limit + 1) };
      const page = await callSlack(http, 'conversations.members', fields, Members, token);
      const more = (page.response_metadata?.next_cursor ?? '') !== '';
      return more || page.members.length > limit ? null : page.members;
    },
    post: async (token, { channel, text, threadTs }) => {
      const fields = {
        channel,
        text: escapedText(text),
        // A preview would open the link before anyone chose to, and tell its site what is in it.
        unfurl_links: 'false',
        unfurl_media: 'false',
        ...(threadTs === undefined ? {} : { thread_ts: threadTs }),
      };
      const posted = await callSlack(http, 'chat.postMessage', fields, Posted, token);
      return posted.ts ?? null;
    },
    openDm: async (token, userId) => {
      const opened = await callSlack(http, 'conversations.open', { users: userId }, Opened, token);
      return opened.channel.id;
    },
    history: async (token, channel, { before, threadTs, limit }) => {
      const messages =
        threadTs === undefined
          ? await channelMessages(http, token, { channel, latest: before, limit: String(limit) })
          : await threadMessages(http, token, { channel, latest: before, ts: threadTs });
      const lines = messages
        .filter((message) => Number(message.ts) < Number(before) && message.text !== '')
        .map((message) => ({ user: message.user ?? null, text: message.text, ts: message.ts }))
        .toSorted((a, b) => Number(a.ts) - Number(b.ts));
      return lines.slice(-limit);
    },
  };
}

/** A channel lists its newest messages first, so one page is enough. */
async function channelMessages(http: HttpOptions, token: string, fields: Record<string, string>) {
  return (await callSlack(http, 'conversations.history', fields, Messages, token)).messages;
}

/**
 * A thread lists its oldest replies first, so its end is on the last page. Each page starts
 * with the thread's first message again, which is kept once.
 */
async function threadMessages(http: HttpOptions, token: string, fields: Record<string, string>) {
  const found = new Map<string, z.infer<typeof Messages>['messages'][number]>();
  let cursor = '';
  for (let page = 0; page < MAX_THREAD_PAGES; page += 1) {
    const asked = { ...fields, limit: String(PAGE_SIZE), ...(cursor === '' ? {} : { cursor }) };
    const listed = await callSlack(http, 'conversations.replies', asked, Messages, token);
    for (const message of listed.messages) found.set(message.ts, message);
    cursor = listed.response_metadata?.next_cursor ?? '';
    if (cursor === '') break;
  }
  return [...found.values()];
}

/** One call. What Slack answers is checked against `shape`. */
export async function callSlack<T extends z.ZodType>(
  http: HttpOptions,
  method: string,
  fields: Record<string, string>,
  shape: T,
  token?: string,
): Promise<z.infer<T>> {
  const response = await request(http, `${API}/${method}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
    body: new URLSearchParams(fields).toString(),
  });
  if (!response?.ok) throw new EaraError('channel_unavailable', 'Slack did not answer');
  const json = await jsonOf(response);
  if (!Ok.safeParse(json).data?.ok) {
    throw new EaraError('channel_unavailable', `Slack refused ${method}`);
  }
  const parsed = shape.safeParse(json);
  if (!parsed.success) {
    throw new EaraError('channel_unavailable', `Slack's ${method} was unreadable`);
  }
  return parsed.data;
}
