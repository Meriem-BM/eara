import { type HttpOptions, isFinal, jsonOf, request, retry, send } from '@eara/connect';
import { EaraError } from '@eara/core';
import { z } from 'zod';
import { botRequest, type NewBot } from './bot.ts';
import { RecallTranscript } from './schemas.ts';

// Recall's REST API (v1). The key goes in a header, and no error raised here carries a
// URL, a response body or meeting content.

export interface RecallClient {
  createBot(input: NewBot): Promise<{ botId: string }>;
  /** The bot made for this booking, if Recall has one. */
  findBot(bookingRef: string): Promise<{ botId: string } | null>;
  /** When each of a company's bots was in its meeting. One that never got in is left out. */
  callsSince(workspaceId: string, day: Date): Promise<Call[]>;
  /**
   * Takes back a scheduled bot (one already gone is fine). `invalid_input` when it's too
   * late: the bot is on its way in.
   */
  deleteBot(botId: string): Promise<void>;
  leave(botId: string): Promise<void>;
  sendChat(botId: string, message: string): Promise<void>;
  /** The final transcript, once Recall has made it (after bot.done). */
  transcript(botId: string): Promise<RecallTranscript>;
}

/** A bot's time in a meeting. `to` is null while it is still there. */
export interface Call {
  from: Date;
  to: Date | null;
}

export interface RecallClientOptions extends HttpOptions {
  apiKey: string;
  /** e.g. us-east-1, eu-central-1 */
  region: string;
}

const CreatedBot = z.looseObject({ id: z.string().min(1) });

const BotList = z.looseObject({ results: z.array(CreatedBot) });

const BotTimes = z.looseObject({
  next: z.string().nullable(),
  results: z.array(
    z.looseObject({
      status_changes: z.array(
        z.looseObject({ code: z.string(), created_at: z.iso.datetime({ offset: true }) }),
      ),
    }),
  ),
});
const IN_CALL = new Set(['in_call_not_recording', 'in_call_recording']);
const LEFT = new Set(['call_ended', 'done', 'fatal']);

const Recording = z.looseObject({
  media_shortcuts: z
    .looseObject({
      transcript: z
        .looseObject({ data: z.looseObject({ download_url: z.url() }) })
        .nullable()
        .optional(),
    })
    .optional(),
});
const RecordedBot = CreatedBot.extend({ recordings: z.array(Recording).optional() });

/** Recall refuses a longer chat message. */
const MAX_CHAT_LENGTH = 4096;

export function createRecallClient(options: RecallClientOptions): RecallClient {
  const bots = `https://${options.region}.recall.ai/api/v1/bot/`;
  const urlOf = (botId: string) => `${bots}${encodeURIComponent(botId)}/`;

  const init = (method: string, body?: unknown): RequestInit => ({
    method,
    headers: {
      authorization: `Token ${options.apiKey}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  async function call(method: string, url: string, body?: unknown): Promise<Response> {
    const response = await request(options, url, init(method, body));
    if (!response?.ok) throw unavailable('Recall did not accept the request');
    return response;
  }

  return {
    createBot: async (bot) => {
      // Asking again after no answer, or a server error, could make a second bot: only a
      // rate limit (nothing was made) is tried again.
      const response = await retry(
        () => send(options, bots, init('POST', botRequest(bot))),
        (tried) => tried?.status === 429,
        options.sleep,
      );
      if (response === null || response.status === 429 || response.status >= 500) {
        throw unavailable('Recall did not accept the request');
      }
      if (!response.ok) throw new EaraError('invalid_input', 'Recall refused the bot');
      const created = parse(CreatedBot, await jsonOf(response));
      return { botId: created.id };
    },
    findBot: async (bookingRef) => {
      const url = `${bots}?metadata__booking_ref=${encodeURIComponent(bookingRef)}`;
      const { results } = parse(BotList, await jsonOf(await call('GET', url)));
      return results[0] === undefined ? null : { botId: results[0].id };
    },
    callsSince: async (workspaceId, day) => {
      const company = `metadata__workspace_id=${encodeURIComponent(workspaceId)}`;
      const since = `join_at_after=${day.toISOString().slice(0, 10)}`;
      const calls: Call[] = [];
      for (let page = 1; ; page += 1) {
        const url = `${bots}?${company}&${since}&page=${page}`;
        const { next, results } = parse(BotTimes, await jsonOf(await call('GET', url)));
        calls.push(...results.flatMap(({ status_changes }) => callOf(status_changes) ?? []));
        if (next === null) return calls;
      }
    },
    deleteBot: async (botId) => {
      const response = await request(options, urlOf(botId), init('DELETE'));
      if (response?.ok || response?.status === 404) return;
      if (isFinal(response))
        throw new EaraError('invalid_input', 'Recall refused to delete the bot');
      throw unavailable('Recall did not accept the request');
    },
    leave: async (botId) => {
      await call('POST', `${urlOf(botId)}leave_call/`);
    },
    sendChat: async (botId, message) => {
      await call('POST', `${urlOf(botId)}send_chat_message/`, {
        message: message.slice(0, MAX_CHAT_LENGTH),
      });
    },
    transcript: async (botId) => {
      const bot = parse(RecordedBot, await jsonOf(await call('GET', urlOf(botId))));
      const url = bot.recordings?.[0]?.media_shortcuts?.transcript?.data.download_url;
      if (url === undefined) throw unavailable('Recall has no transcript yet');
      // A signed storage link: it carries its own signature, and storage refuses a
      // request that also sends Recall's API key.
      const file = await send(options, url, { method: 'GET' });
      if (!file?.ok) throw unavailable('Recall transcript download failed');
      return parse(RecallTranscript, await jsonOf(file));
    },
  };
}

function callOf(changes: ReadonlyArray<{ code: string; created_at: string }>): Call | null {
  const firstOf = (codes: ReadonlySet<string>) => {
    const times = changes
      .filter(({ code }) => codes.has(code))
      .map((c) => Date.parse(c.created_at));
    return times.length === 0 ? null : new Date(Math.min(...times));
  };
  const from = firstOf(IN_CALL);
  return from === null ? null : { from, to: firstOf(LEFT) };
}

const unavailable = (message: string) => new EaraError('channel_unavailable', message);

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw unavailable('Recall sent an unexpected reply');
  return parsed.data;
}
