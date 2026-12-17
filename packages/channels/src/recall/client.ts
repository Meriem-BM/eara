import { EaraError } from '@eara/core';
import { z } from 'zod';
import { RecallTranscript } from './transcript.ts';

// Recall's REST API (v1). The key goes in a header; no error raised here carries a
// URL, a response body or meeting content.

export interface RecallClient {
  createBot(input: NewBot): Promise<{ botId: string }>;
  /** Takes back a scheduled bot; one already gone is fine. */
  deleteBot(botId: string): Promise<void>;
  leave(botId: string): Promise<void>;
  sendChat(botId: string, message: string): Promise<void>;
  /** The final transcript, once Recall has made it (after bot.done). */
  transcript(botId: string): Promise<RecallTranscript>;
}

export interface NewBot {
  meetingUrl: string;
  botName: string;
  /** Our page the bot opens: it carries meeting audio to the voice agent and back. */
  outputMediaUrl: string;
  /** Where the bot streams live transcript and participant events. */
  realtimeUrl: string;
  /** Returned on every webhook about this bot. */
  metadata: Record<string, string>;
  /** Schedule it to join then, rather than now. */
  joinAt?: Date;
}

export interface RecallClientOptions {
  apiKey: string;
  /** e.g. us-east-1, eu-central-1 */
  region: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const MAX_RETRIES = 2;
const BACKOFF_MS = 500;
const REALTIME_EVENTS = [
  'transcript.data',
  'transcript.partial_data',
  'participant_events.join',
  'participant_events.leave',
  'participant_events.speech_on',
  'participant_events.speech_off',
];

const Bot = z.looseObject({
  id: z.string().min(1),
  recordings: z
    .array(
      z.looseObject({
        media_shortcuts: z
          .looseObject({
            transcript: z
              .looseObject({ data: z.looseObject({ download_url: z.url() }) })
              .nullable()
              .optional(),
          })
          .optional(),
      }),
    )
    .optional(),
});

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createRecallClient(options: RecallClientOptions): RecallClient {
  const base = `https://${options.region}.recall.ai/api/v1`;
  const sleep = options.sleep ?? wait;

  async function call(
    path: string,
    init: { method: string; body?: unknown; notFoundIsDone?: boolean; creates?: boolean },
  ): Promise<unknown> {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      if (attempt > 0) await sleep(BACKOFF_MS * 2 ** (attempt - 1));
      const response = await send(`${base}${path}`, init);
      if (response?.ok) return response.json().catch(() => null);
      if (response?.status === 404 && init.notFoundIsDone === true) return null;
      if (init.creates === true) {
        // Asking again after no answer, or a server error, could make a second bot:
        // only a rate limit (nothing was made) is retried; a refusal is final.
        if (response !== null && response.status !== 429 && response.status < 500) {
          throw new EaraError('invalid_input', 'Recall refused the bot');
        }
        if (response?.status !== 429) break;
        continue;
      }
      // A refused request (bad meeting link, unknown bot) fails the same way every time.
      if (response !== null && response.status !== 429 && response.status < 500) break;
    }
    throw new EaraError('channel_unavailable', 'Recall did not accept the request');
  }

  async function send(url: string, init: { method: string; body?: unknown }) {
    try {
      return await options.fetch(url, {
        method: init.method,
        headers: {
          authorization: `Token ${options.apiKey}`,
          ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      });
    } catch {
      // Network or timeout: retried, then channel_unavailable.
      return null;
    }
  }

  const parse = <T>(schema: z.ZodType<T>, value: unknown): T => {
    const parsed = schema.safeParse(value);
    if (!parsed.success)
      throw new EaraError('channel_unavailable', 'Recall sent an unexpected reply');
    return parsed.data;
  };

  return {
    createBot: async (bot) => {
      const created = parse(
        Bot,
        await call('/bot/', {
          method: 'POST',
          creates: true,
          body: {
            meeting_url: bot.meetingUrl,
            bot_name: bot.botName,
            ...(bot.joinAt === undefined ? {} : { join_at: bot.joinAt.toISOString() }),
            metadata: bot.metadata,
            // The page runs voice detection and audio playback; the 2-core default stutters.
            variant: {
              google_meet: 'web_4_core',
              zoom: 'web_4_core',
              microsoft_teams: 'web_4_core',
            },
            output_media: { camera: { kind: 'webpage', config: { url: bot.outputMediaUrl } } },
            automatic_leave: { everyone_left_timeout: { timeout: 30 } },
            recording_config: {
              // Without this, Recall sends no join, leave or speech events.
              participant_events: {},
              // Accuracy mode delays live events by minutes: too late to talk.
              transcript: {
                provider: {
                  // Low latency supports English only, and Recall refuses it unless that is said.
                  recallai_streaming: { mode: 'prioritize_low_latency', language_code: 'en' },
                },
              },
              realtime_endpoints: [
                { type: 'websocket', url: bot.realtimeUrl, events: REALTIME_EVENTS },
              ],
            },
          },
        }),
      );
      return { botId: created.id };
    },
    deleteBot: async (botId) => {
      await call(`/bot/${encodeURIComponent(botId)}/`, { method: 'DELETE', notFoundIsDone: true });
    },
    leave: async (botId) => {
      await call(`/bot/${encodeURIComponent(botId)}/leave_call/`, { method: 'POST' });
    },
    sendChat: async (botId, message) => {
      await call(`/bot/${encodeURIComponent(botId)}/send_chat_message/`, {
        method: 'POST',
        body: { message: message.slice(0, 4096) },
      });
    },
    transcript: async (botId) => {
      const bot = parse(Bot, await call(`/bot/${encodeURIComponent(botId)}/`, { method: 'GET' }));
      return download(bot.recordings?.[0]?.media_shortcuts?.transcript?.data.download_url);
    },
  };

  async function download(url: string | undefined): Promise<RecallTranscript> {
    if (url === undefined)
      throw new EaraError('channel_unavailable', 'Recall has no transcript yet');
    // A signed storage link: it carries its own signature, and storage refuses a
    // request that also sends Recall's API key.
    const response = await options
      .fetch(url, { method: 'GET', signal: AbortSignal.timeout(options.timeoutMs ?? 15_000) })
      .catch(() => null);
    if (response === null || !response.ok) {
      throw new EaraError('channel_unavailable', 'Recall transcript download failed');
    }
    return parse(RecallTranscript, await response.json().catch(() => null));
  }
}
