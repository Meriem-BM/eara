import { hkdfSync } from 'node:crypto';
import { createAgent } from '@eara/agent';
import { createCalendarReader, createGoogleClient, createRecallClient } from '@eara/channels';
import { createModels, readLlmEnv } from '@eara/llm';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createAgentLog,
  createDatabase,
  createPgAssistantStore,
  createPgCalendarAccounts,
  createPgConnectionDirectory,
  createPgInviteStore,
  createPgJobQueue,
  createPgMemberDirectory,
  createPgScopedStore,
  createPgTeamStore,
  createPgWorkspaceDirectory,
  pingDatabase,
} from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { cachedKeys, fetchJwks } from './auth/jwks.ts';
import { createTokenVerifier } from './auth/token.ts';
import { logInfo } from './common/log.ts';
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

// Webhooks queue their slow work (replies, finished meetings) for the worker.
const jobs = createPgJobQueue(db, ids);

const channels =
  env.CHANNEL_LINK_SECRET === undefined
    ? null
    : {
        connections: createPgConnectionDirectory(db),
        linkSecret: env.CHANNEL_LINK_SECRET,
        clock,
        jobs,
        telegram:
          env.TELEGRAM_BOT_USERNAME === undefined || env.TELEGRAM_WEBHOOK_SECRET === undefined
            ? null
            : {
                botUsername: env.TELEGRAM_BOT_USERNAME,
                webhookSecret: env.TELEGRAM_WEBHOOK_SECRET,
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
        resend:
          env.RESEND_WEBHOOK_SECRET === undefined
            ? null
            : { webhookSecret: env.RESEND_WEBHOOK_SECRET },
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
        jobs,
        assistants: createPgAssistantStore(db),
      };

/** Members' Google Calendars, when the OAuth client and the sealing key are set. */
const calendar =
  env.GOOGLE_CLIENT_ID === undefined ||
  env.GOOGLE_CLIENT_SECRET === undefined ||
  env.GOOGLE_REDIRECT_URL === undefined ||
  env.CALENDAR_TOKEN_KEY === undefined
    ? null
    : (() => {
        const key = Buffer.from(env.CALENDAR_TOKEN_KEY, 'base64');
        return {
          accounts: createPgCalendarAccounts(db, key),
          google: createGoogleClient({
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            redirectUrl: env.GOOGLE_REDIRECT_URL,
            fetch,
          }),
          // Its own key, derived: a sign-in state is never a sealed token, or the reverse.
          stateKey: Buffer.from(hkdfSync('sha256', key, '', 'eara google sign-in state', 32)),
          clock,
        };
      })();

const read = createMemoryReader({
  scopedStore,
  embedder: models.embedder,
  planner: models.planner,
  answerer: models.answerer,
  clock,
  ids,
});
const agent =
  env.ASK_ENGINE === 'agent'
    ? createAgent({
        model: models.agent,
        reader: read,
        log: createAgentLog(db),
        clock,
        ids,
        ...(calendar === null
          ? {}
          : {
              calendar: createCalendarReader({
                accounts: calendar.accounts,
                assistants: createPgAssistantStore(db),
                google: calendar.google,
                clock,
              }),
            }),
      })
    : null;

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
  read,
  agent,
  assistants: createPgAssistantStore(db),
  channels,
  meetings,
  onboarding: {
    directory: createPgWorkspaceDirectory(db),
    invites: createPgInviteStore(db),
    team: createPgTeamStore(db),
    connections: createPgConnectionDirectory(db),
    jobs,
    clock,
    ids,
  },
  calendar,
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logInfo('api listening', {
    port: info.port,
    extractor: models.extractor.version,
    resolver: models.resolver.version,
    embedder: models.embedder.version,
    planner: models.planner.version,
    answerer: models.answerer.version,
    askEngine: env.ASK_ENGINE,
    agent: models.agent.version,
  });
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close();
    void Promise.all([db.destroy(), workerDb.destroy()]);
  });
}
