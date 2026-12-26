import { createAgent, createMayAsk, createMayLookUp, QUESTIONS_PER_MINUTE } from '@eara/agent';
import { logError, logInfo } from '@eara/config';
import {
  createCalendarBooking,
  createCalendarReader,
  createGithubReader,
  createGithubWriter,
} from '@eara/integrations';
import {
  createModels,
  logModelCalls,
  logModelFailures,
  readLlmEnv,
  requireAgentPrices,
} from '@eara/llm';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createDatabase,
  createPgAgentLog,
  createPgAgentOperations,
  createPgAssistantStore,
  createPgConnectionDirectory,
  createPgInviteStore,
  createPgJobQueue,
  createPgMemberDirectory,
  createPgModelUsage,
  createPgQuestionCounter,
  createPgScopedStore,
  createPgTeamStore,
  createPgWebLookupCounter,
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
import { connectCalendar } from './services/calendar.ts';
import { connectChannels } from './services/channels.ts';
import { connectGithub } from './services/github.ts';
import { connectRecall } from './services/recall.ts';
import { missingSettings } from './services/setup.ts';
import { connectSlack } from './services/slack.ts';
import { connectWeb } from './services/web.ts';
import { finishRequests } from './shutdown.ts';

// Composition root: everything the app runs on is built and wired together here. An
// outside service whose settings are missing is null, and its routes don't exist.
// Env and prompts are checked before anything listens: bad config stops startup.

/** Longer than a chat answer may take. docker-compose.yml allows a little more. */
const FINISH_REQUESTS_MS = 25_000;

// ---- settings ------------------------------------------------------------

const env = readApiEnv(process.env);
const llmEnv = readLlmEnv(process.env);
requireAgentPrices(llmEnv);
const emailAddress = env.EMAIL_ADDRESS ?? null;

const clock = { now: () => new Date() };
const ids = { uuid: () => crypto.randomUUID() };

// ---- database ------------------------------------------------------------

const onConnectionLost = (code: string) => logError('database connection lost', { code });
const db = createDatabase(env.DATABASE_URL, { onConnectionLost });
const workerDb = createDatabase(env.DATABASE_WORKER_URL, { onConnectionLost });

const scopedStore = createPgScopedStore(db);
const assistants = createPgAssistantStore(db);
const connections = createPgConnectionDirectory(db);
const team = createPgTeamStore(db);
/** Webhooks queue their slow work (replies, finished meetings) for the worker. */
const jobs = createPgJobQueue(db, ids);

// ---- models --------------------------------------------------------------

const watch = connectLangfuseFromEnv(env);
const usage = createPgModelUsage(db, clock, () => logError('model usage not saved'));
const watchers = [watch?.telemetry ?? null, usage];
const models = await createModels(
  llmEnv,
  logModelCalls(...watchers),
  logModelFailures(...watchers),
);

// ---- outside services ----------------------------------------------------

const channels = connectChannels(env);
const recall = connectRecall(env);
const calendar = connectCalendar(env, db);
const slack = connectSlack(env, db);
const web = connectWeb(env);
const github = connectGithub(env, db);

/** The asker's calendar for the agent: read, and booked on. */
function calendarFor(google: NonNullable<typeof calendar>) {
  const deps = { ...google, assistants, clock, team, assistantAddress: emailAddress };
  return { calendar: createCalendarReader(deps), booking: createCalendarBooking(deps) };
}

/** The asker's GitHub for the agent: read, and changed after a yes. */
function githubFor(account: NonNullable<typeof github>) {
  const deps = { ...account, clock, fetch };
  return { github: createGithubReader(deps), githubChanges: createGithubWriter(deps) };
}

// ---- memory and the agent ------------------------------------------------

const read = createMemoryReader({ scopedStore, embedder: models.embedder, clock });
const write = createMemoryWriter({
  scopedStore,
  systemStore: createPgSystemStore(workerDb),
  embedder: models.embedder,
  extractor: models.extractor,
  resolver: models.resolver,
  clock,
  ids,
  ...(watch === null ? {} : { telemetry: watch.telemetry }),
});

const agent = createAgent({
  model: models.agent,
  replies: models.replies,
  instructions: models.instructions,
  reader: read,
  log: createPgAgentLog(db),
  operations: createPgAgentOperations(db),
  mayAsk: createMayAsk(createPgQuestionCounter(db), clock, {
    perMinute: QUESTIONS_PER_MINUTE,
    perPerson: env.DAILY_QUESTIONS_PER_PERSON,
    perCompany: env.DAILY_QUESTIONS_PER_COMPANY,
    overall: env.DAILY_QUESTIONS_TOTAL,
  }),
  clock,
  ids,
  ...(watch === null ? {} : { telemetry: watch.telemetry }),
  mayLookUp: createMayLookUp(
    createPgWebLookupCounter(db),
    clock,
    env.DAILY_WEB_LOOKUPS_PER_COMPANY,
  ),
  ...(web === null ? {} : { web }),
  ...(github === null ? {} : githubFor(github)),
  ...(calendar === null ? {} : calendarFor(calendar)),
});

// ---- the app -------------------------------------------------------------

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
  write,
  read,
  agent,
  assistants,
  channels: channels && { ...channels, connections, clock, jobs },
  meetings: recall && { ...recall, assistants, clock, jobs },
  onboarding: {
    directory: createPgWorkspaceDirectory(db),
    invites: createPgInviteStore(db),
    team,
    connections,
    jobs,
    clock,
    ids,
    emailAddress,
  },
  calendar: calendar && { ...calendar, clock },
  github: github && { ...github, clock },
  slack: slack && { ...slack, assistants, jobs, clock },
  missingSettings: missingSettings(process.env),
});

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  logInfo('api listening', {
    port: info.port,
    extractor: models.extractor.version,
    resolver: models.resolver.version,
    embedder: models.embedder.version,
    agent: models.agent.version,
  });
});

/** Requests first: they need the database, and their traces are sent after them. */
async function stop(): Promise<void> {
  const finished = await finishRequests(server, FINISH_REQUESTS_MS);
  if (!finished) logError('requests cut off at shutdown');
  await Promise.all([db.destroy(), workerDb.destroy(), watch?.shutdown()]);
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
