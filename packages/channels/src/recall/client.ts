import { isFinal, jsonOf, request, retry, send } from '@eara/connect';
import { EaraError } from '@eara/core';
import type { z } from 'zod';
import { botRequest } from './bot.ts';
import { BotList, BotTimes, CreatedBot, RecordedBot } from './schemas/client.ts';
import { Participants, RecallTranscript } from './schemas/transcript.ts';
import type { Call, RecallClient, RecallClientOptions } from './types/client.ts';

// Recall's REST API (v1). The key goes in a header, and no error raised here carries a
// URL, a response body or meeting content.

const IN_CALL = new Set(['in_call_not_recording', 'in_call_recording']);
const LEFT = new Set(['call_ended', 'done', 'fatal']);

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
      const made = bot.recordings?.[0]?.media_shortcuts;
      const words = made?.transcript?.data.download_url;
      if (words === undefined) throw unavailable('Recall has no transcript yet');
      const people = made?.participant_events?.data.participants_download_url;
      const [transcript, participants] = await Promise.all([
        download(words),
        people === undefined ? [] : download(people),
      ]);
      return {
        transcript: parse(RecallTranscript, transcript),
        participants: parse(Participants, participants),
      };
    },
  };

  /**
   * A signed storage link: it carries its own signature, and storage refuses a request that also
   * sends Recall's API key.
   */
  async function download(url: string): Promise<unknown> {
    const file = await send(options, url, { method: 'GET' });
    if (!file?.ok) throw unavailable('Recall download failed');
    return jsonOf(file);
  }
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
