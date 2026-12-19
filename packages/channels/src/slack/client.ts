import { EaraError } from '@eara/core';
import { z } from 'zod';
import type { HttpOptions } from '../common/types/http.ts';
import type {
  SlackApi,
  SlackSignIn,
  SlackSignInOptions,
  SlackUser,
} from '../common/types/slack.ts';
import { jsonOf, request } from '../common/utils/http.ts';

// Slack's Web API: form-encoded calls, answered 200 with { ok, error } either way.
// Tokens go in the Authorization header; no error raised here names one.

const API = 'https://slack.com/api';
const AUTHORIZE_URL = 'https://slack.com/oauth/v2/authorize';

/** Reading what is said where it's invited, writing back, and matching people by email. */
const BOT_SCOPES = [
  'channels:history',
  'channels:read',
  'groups:history',
  'groups:read',
  'im:history',
  'im:write',
  'mpim:history',
  'mpim:read',
  'chat:write',
  'users:read',
  'users:read.email',
];

const Ok = z.object({ ok: z.boolean() });
const Posted = z.object({ ts: z.string().min(1).optional() });
const Installed = z.object({
  access_token: z.string().min(1),
  bot_user_id: z.string().min(1),
  team: z.object({ id: z.string().min(1), name: z.string() }),
});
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
});

async function call<T extends z.ZodType>(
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
  if (!parsed.success)
    throw new EaraError('channel_unavailable', `Slack's ${method} was unreadable`);
  return parsed.data;
}

export function createSlackSignIn(options: SlackSignInOptions): SlackSignIn {
  const { clientId, clientSecret, redirectUrl } = options;
  return {
    authUrl: (state) => {
      const query = new URLSearchParams({
        client_id: clientId,
        scope: BOT_SCOPES.join(','),
        redirect_uri: redirectUrl,
        state,
      });
      return `${AUTHORIZE_URL}?${query}`;
    },
    exchange: async (code) => {
      const fields = {
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUrl,
      };
      const installed = await call(options, 'oauth.v2.access', fields, Installed).catch(() => {
        throw new EaraError('invalid_input', 'Slack refused the install');
      });
      return {
        teamId: installed.team.id,
        teamName: installed.team.name,
        botUserId: installed.bot_user_id,
        botToken: installed.access_token,
      };
    },
    revoke: async (botToken) => {
      await call(options, 'auth.revoke', {}, Ok, botToken).catch((error: unknown) => {
        // Already removed from the Slack side: nothing left to take back.
        if (!(error instanceof EaraError)) throw error;
      });
    },
  };
}

export function createSlackApi(http: HttpOptions): SlackApi {
  return {
    user: async (token, userId): Promise<SlackUser> => {
      const { user } = await call(http, 'users.info', { user: userId }, UserInfo, token);
      return {
        name: user.profile.real_name || user.name,
        email: user.profile.email?.toLowerCase() ?? null,
        bot: user.is_bot === true,
      };
    },
    channelName: async (token, channel) => {
      const info = await call(http, 'conversations.info', { channel }, ChannelInfo, token);
      return info.channel.name ?? null;
    },
    members: async (token, channel, limit) => {
      const fields = { channel, limit: String(limit + 1) };
      const page = await call(http, 'conversations.members', fields, Members, token);
      const more = (page.response_metadata?.next_cursor ?? '') !== '';
      return more || page.members.length > limit ? null : page.members;
    },
    post: async (token, { channel, text, threadTs }) => {
      const fields = { channel, text, ...(threadTs === undefined ? {} : { thread_ts: threadTs }) };
      const posted = await call(http, 'chat.postMessage', fields, Posted, token);
      return posted.ts ?? null;
    },
    openDm: async (token, userId) => {
      const opened = await call(http, 'conversations.open', { users: userId }, Opened, token);
      return opened.channel.id;
    },
    history: async (token, channel, { before, threadTs, limit }) => {
      // A thread lists oldest first, parent included; a channel lists newest first.
      const { messages } =
        threadTs === undefined
          ? await call(
              http,
              'conversations.history',
              { channel, latest: before, limit: String(limit) },
              Messages,
              token,
            )
          : await call(
              http,
              'conversations.replies',
              { channel, ts: threadTs, latest: before, limit: String(limit + 1) },
              Messages,
              token,
            );
      const lines = messages
        .filter((message) => Number(message.ts) < Number(before) && message.text !== '')
        .map((message) => ({ user: message.user ?? null, text: message.text, ts: message.ts }))
        .toSorted((a, b) => Number(a.ts) - Number(b.ts));
      return lines.slice(-limit);
    },
  };
}
