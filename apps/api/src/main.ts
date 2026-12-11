import { createModels, readLlmEnv } from '@eara/llm';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createDatabase,
  createPgMemberDirectory,
  createPgScopedStore,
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
