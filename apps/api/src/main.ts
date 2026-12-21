import { createAgent } from '@eara/agent';
import { createCalendarBooking, createCalendarReader } from '@eara/channels';
import { logInfo } from '@eara/config';
import { createModels, logModelCalls, readLlmEnv } from '@eara/llm';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createAgentLog,
  createAgentOperations,
  createDatabase,
  createPgAssistantStore,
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
import { connectLangfuseFromEnv } from '@eara/telemetry';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { cachedKeys, fetchJwks } from './auth/jwks.ts';
import { createTokenVerifier } from './auth/token.ts';
import { readApiEnv } from './config/env.ts';
import { connectCalendar } from './integrations/calendar.ts';
import { connectChannels } from './integrations/channels.ts';
import { connectRecall } from './integrations/recall.ts';
import { missingSettings } from './integrations/setup.ts';
import { connectSlack } from './integrations/slack.ts';

// Composition root: everything the app runs on is built and wired together here. An
// outside service whose settings are missing is null, and its routes don't exist.
// Env and prompts are checked before anything listens: bad config stops startup.
const env = readApiEnv(process.env);
const watch = connectLangfuseFromEnv(env);
const models = await createModels(readLlmEnv(process.env), logModelCalls(watch?.telemetry ?? null));
const db = createDatabase(env.DATABASE_URL);
const workerDb = createDatabase(env.DATABASE_WORKER_URL);

const scopedStore = createPgScopedStore(db);
const clock = { now: () => new Date() };
const ids = { uuid: () => crypto.randomUUID() };

// Webhooks queue their slow work (replies, finished meetings) for the worker.
const jobs = createPgJobQueue(db, ids);

const assistants = createPgAssistantStore(db);
const connections = createPgConnectionDirectory(db);

const channels = connectChannels(env);
const recall = connectRecall(env);
const calendar = connectCalendar(env, db);
const slack = connectSlack(env, db);

const read = createMemoryReader({
  scopedStore,
  embedder: models.embedder,
  planner: models.planner,
  answerer: models.answerer,
  clock,
  ids,
});
/** The asker's calendar for the agent: read, and booked on. */
function calendarFor(google: NonNullable<typeof calendar>) {
  const deps = {
    ...google,
    assistants,
    clock,
    team: createPgTeamStore(db),
    assistantAddress: env.EMAIL_ADDRESS ?? null,
  };
  return { calendar: createCalendarReader(deps), booking: createCalendarBooking(deps) };
}
const agent =
  env.ASK_ENGINE === 'agent'
    ? createAgent({
        model: models.agent,
        replies: models.replies,
        instructions: models.instructions,
        reader: read,
        log: createAgentLog(db),
        operations: createAgentOperations(db),
        clock,
        ids,
        ...(watch === null ? {} : { telemetry: watch.telemetry }),
        ...(calendar === null ? {} : calendarFor(calendar)),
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
  assistants,
  channels: channels && { ...channels, connections, clock, jobs },
  meetings: recall && { ...recall, assistants, clock, jobs },
  onboarding: {
    directory: createPgWorkspaceDirectory(db),
    invites: createPgInviteStore(db),
    team: createPgTeamStore(db),
    connections,
    jobs,
    clock,
    ids,
    emailAddress: env.EMAIL_ADDRESS ?? null,
  },
  calendar: calendar && { ...calendar, clock },
  slack: slack && { ...slack, assistants, jobs, clock },
  missingSettings: missingSettings(process.env),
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
    void Promise.all([db.destroy(), workerDb.destroy(), watch?.shutdown()]);
  });
}
