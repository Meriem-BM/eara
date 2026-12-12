import { createRecallClient, createTelegramClient } from '@eara/channels';
import { isEaraError } from '@eara/core';
import { createModels, readLlmEnv } from '@eara/llm';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createDatabase,
  createPgConnectionDirectory,
  createPgMemberDirectory,
  createPgScopedStore,
  pingDatabase,
} from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { cachedKeys, fetchJwks } from './auth/jwks.ts';
import { createTokenVerifier } from './auth/token.ts';
import { logError, logInfo } from './common/log.ts';
import { readApiEnv } from './config/env.ts';

// Composition root: the only place adapters are built and wired together.
// Env and prompts are checked before anything listens: bad config stops startup.
const env = readApiEnv(process.env);
const models = await createModels(readLlmEnv(process.env));
const db = createDatabase(env.DATABASE_URL);
const workerDb = createDatabase(env.DATABASE_WORKER_URL);

const scopedStore = createPgScopedStore(db);
const clock = { now: () => new Date() };
const ids = { uuid: () => crypto.randomUUID() };

// Work done after a webhook's response (Telegram replies). This is its edge: a
// failure is logged here, once, by code only.
const runLater = (task: () => Promise<void>) => {
  task().catch((error: unknown) => {
    logError('channel task failed', {
      error: isEaraError(error) ? error.code : error instanceof Error ? error.name : 'unknown',
    });
  });
};

const channels =
  env.CHANNEL_LINK_SECRET === undefined
    ? null
    : {
        connections: createPgConnectionDirectory(db),
        linkSecret: env.CHANNEL_LINK_SECRET,
        clock,
        runLater,
        telegram:
          env.TELEGRAM_BOT_TOKEN === undefined ||
          env.TELEGRAM_BOT_USERNAME === undefined ||
          env.TELEGRAM_WEBHOOK_SECRET === undefined
            ? null
            : {
                botUsername: env.TELEGRAM_BOT_USERNAME,
                webhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
                client: createTelegramClient({ token: env.TELEGRAM_BOT_TOKEN, fetch }),
              },
        email:
          env.EMAIL_DOMAIN === undefined ||
          env.EMAIL_INBOUND_SECRET === undefined ||
          env.EMAIL_AUTHSERV_ID === undefined
            ? null
            : {
                domain: env.EMAIL_DOMAIN,
                inboundSecret: env.EMAIL_INBOUND_SECRET,
                authservId: env.EMAIL_AUTHSERV_ID,
              },
      };

const meetings =
  env.RECALL_API_KEY === undefined ||
  env.RECALL_REGION === undefined ||
  env.RECALL_WEBHOOK_SECRET === undefined ||
  env.VOICE_PAGE_URL === undefined ||
  env.VOICE_REALTIME_URL === undefined ||
  env.VOICE_SESSION_SECRET === undefined
    ? null
    : {
        recall: createRecallClient({
          apiKey: env.RECALL_API_KEY,
          region: env.RECALL_REGION,
          fetch,
        }),
        webhookSecret: env.RECALL_WEBHOOK_SECRET,
        sessionSecret: env.VOICE_SESSION_SECRET,
        voice: { pageUrl: env.VOICE_PAGE_URL, realtimeUrl: env.VOICE_REALTIME_URL },
        clock,
        runLater,
      };

const app = createApp({
  pingDatabase: () => pingDatabase(db),
  auth: {
    verifyToken: createTokenVerifier({
      keys: cachedKeys(fetchJwks(env.AUTH_JWKS_URL)),
      issuer: env.AUTH_ISSUER,
      audience: env.AUTH_AUDIENCE,
    }),
    members: createPgMemberDirectory(db),
  },
  write: createMemoryWriter({
    scopedStore,
    systemStore: createPgSystemStore(workerDb),
    embedder: models.embedder,
    extractor: models.extractor,
    resolver: models.resolver,
    clock,
    ids,
  }),
  read: createMemoryReader({
    scopedStore,
    embedder: models.embedder,
    planner: models.planner,
    answerer: models.answerer,
    clock,
    ids,
  }),
  channels,
  meetings,
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logInfo('api listening', {
    port: info.port,
    extractor: models.extractor.version,
    resolver: models.resolver.version,
    embedder: models.embedder.version,
    planner: models.planner.version,
    answerer: models.answerer.version,
  });
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close();
    void Promise.all([db.destroy(), workerDb.destroy()]);
  });
}
