import { createAgent, createMayAsk, createMayLookUp, QUESTIONS_PER_MINUTE } from '@eara/agent';
import { createMeetingJoiner } from '@eara/channels';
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
import { createMemoryEditor, createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createDatabase,
  createPgAgentLog,
  createPgAgentOperations,
  createPgAssistantDirectory,
  createPgAssistantStore,
  createPgConnectionDirectory,
  createPgJobQueue,
  createPgMeetingBots,
  createPgMeetingInviteDirectory,
  createPgMeetingInvites,
  createPgMemberDirectory,
  createPgModelUsage,
  createPgPrivacyControls,
  createPgQuestionCounter,
  createPgScopedStore,
  createPgTeamStore,
  createPgWebLookupCounter,
} from '@eara/storage';
import {
  createPgAgentRunExpiry,
  createPgExpiryDirectory,
  createPgHealthStore,
  createPgInboundQueue,
  createPgJobStore,
  createPgOperationReconcile,
  createPgOwedExports,
  createPgSystemStore,
} from '@eara/storage/system';
import { connectLangfuseFromEnv } from '@eara/telemetry';
import { createWatch } from './alerts/watch.ts';
import type { ScheduleDeps } from './common/types/schedule.ts';
import { finishedWithin } from './common/utils/time.ts';
import { readWorkerEnv } from './config/env.ts';
import { createHandlers } from './jobs/handlers.ts';
import { retryWait } from './jobs/retry.ts';
import { startJobs } from './jobs/start.ts';
import { calendarFinder, githubFinders, joinFinder, ownFinders } from './schedule/operations.ts';
import { repeat } from './schedule/repeat.ts';
import { scheduledLoops } from './schedule/schedule.ts';
import { connectAlerts } from './services/alerts.ts';
import { connectCalendar } from './services/calendar.ts';
import { connectClerk } from './services/clerk.ts';
import { connectDiscord, listenToDiscord } from './services/discord.ts';
import { connectGithub } from './services/github.ts';
import { connectRecall, voiceConfig } from './services/recall.ts';
import { connectResend } from './services/resend.ts';
import { connectSlack } from './services/slack.ts';
import { connectTelegram } from './services/telegram.ts';
import { connectWeb } from './services/web.ts';

// Composition root: everything the worker runs on is built and wired together here. An
// outside service whose settings are missing is null, and its work waits or is left out.
// Settings and prompts are checked before anything starts: bad config stops startup.

/** To finish the work in progress, then to send the last traces: under Docker's 30 seconds. */
const FINISH_MS = 20_000;
const CLOSE_MS = 5_000;

const clock = { now: () => new Date() };
const ids = { uuid: () => crypto.randomUUID() };

// ---- settings ------------------------------------------------------------

const env = readWorkerEnv(process.env);
const llmEnv = readLlmEnv(process.env);
requireAgentPrices(llmEnv);
const watch = connectLangfuseFromEnv(env);

// ---- database ------------------------------------------------------------

const onConnectionLost = (code: string) => logError('database connection lost', { code });
const db = createDatabase(env.DATABASE_URL, { onConnectionLost });
const workerDb = createDatabase(env.DATABASE_WORKER_URL, { onConnectionLost });

const scopedStore = createPgScopedStore(db);
const systemStore = createPgSystemStore(workerDb);
const assistants = createPgAssistantStore(db);
const directory = createPgAssistantDirectory(db);
const inviters = createPgMeetingInviteDirectory(db);
const team = createPgTeamStore(db);
const agentLog = createPgAgentLog(db);
const operations = createPgAgentOperations(db);
const queue = createPgJobQueue(db, ids);
const jobStore = createPgJobStore(workerDb);
const owedExports = createPgOwedExports(workerDb, ids);

// ---- models --------------------------------------------------------------

const usage = createPgModelUsage(db, clock, () => logError('model usage not saved'));
const watchers = [watch?.telemetry ?? null, usage];
const models = await createModels(
  llmEnv,
  logModelCalls(...watchers),
  logModelFailures(...watchers),
);
const { embedder, extractor, resolver } = models;

// ---- outside services ----------------------------------------------------

const telegram = connectTelegram(env);
const resend = connectResend(env);
const recall = connectRecall(env);
const slack = connectSlack(env, db);
const discord = connectDiscord(env);
const voice = voiceConfig(env);
const web = connectWeb(env);
const github = connectGithub(env, db, clock);
const githubChanges = github && createGithubWriter(github);
const google = connectCalendar(env, db);
const calendarDeps = google && {
  ...google,
  assistants,
  clock,
  team,
  assistantAddress: resend?.address ?? null,
};
const calendar = calendarDeps && createCalendarReader(calendarDeps);
const calendarBooking = calendarDeps && createCalendarBooking(calendarDeps);

const meetings = recall && voice && createMeetingJoiner({ ...voice, recall, assistants, clock });

// ---- memory and the agent ------------------------------------------------

const write = createMemoryWriter({
  scopedStore,
  systemStore,
  embedder,
  extractor,
  resolver,
  clock,
  ids,
  messagesPerDay: env.DAILY_MESSAGES_PER_COMPANY,
  ...(watch === null ? {} : { telemetry: watch.telemetry }),
});
const read = createMemoryReader({ scopedStore, embedder, clock });
const mayAsk = createMayAsk(createPgQuestionCounter(db), clock, {
  perMinute: QUESTIONS_PER_MINUTE,
  perPerson: env.DAILY_QUESTIONS_PER_PERSON,
  perCompany: env.DAILY_QUESTIONS_PER_COMPANY,
  overall: env.DAILY_QUESTIONS_TOTAL,
});
const agent = createAgent({
  model: models.agent,
  replies: models.replies,
  instructions: models.instructions,
  reader: read,
  editor: createMemoryEditor({ scopedStore, systemStore, embedder, clock, ids }),
  data: {
    privacy: createPgPrivacyControls(db, ids),
    team,
    canEmail: resend !== null,
  },
  log: agentLog,
  operations,
  mayAsk,
  clock,
  ids,
  mayLookUp: createMayLookUp(
    createPgWebLookupCounter(db),
    clock,
    env.DAILY_WEB_LOOKUPS_PER_COMPANY,
  ),
  ...(web === null ? {} : { web }),
  ...(github === null ? {} : { github: createGithubReader(github) }),
  ...(githubChanges === null ? {} : { githubChanges }),
  ...(calendar === null ? {} : { calendar }),
  ...(calendarBooking === null ? {} : { booking: calendarBooking }),
  ...(meetings === null ? {} : { meetings }),
  ...(watch === null ? {} : { telemetry: watch.telemetry }),
});

// ---- jobs ----------------------------------------------------------------

const handlers = createHandlers({
  telegram,
  email: resend,
  signUps: connectClerk(env),
  appUrl: env.APP_URL,
  recall,
  joinsMeetings: meetings !== null,
  team,
  slack,
  discord,
  calendar,
  write,
  read,
  agent,
  agentLog,
  owedExports,
  telemetry: watch?.telemetry ?? null,
  assistants,
  directory,
  members: createPgMemberDirectory(db),
  connections: createPgConnectionDirectory(db),
  emailCheck: models.emailCheck,
  invites: createPgMeetingInvites(db),
  inviters,
  clock,
});
const jobs = await startJobs(env.DATABASE_WORKER_URL, {
  store: jobStore,
  handlers,
  clock,
  waitAfter: retryWait,
});

// ---- timers --------------------------------------------------------------

const schedule: ScheduleDeps = {
  inbox: {
    queue: createPgInboundQueue(workerDb),
    write,
    clock,
    limits: { quietMs: env.CHAT_QUIET_MS, maxBatch: env.CHAT_MAX_BATCH },
  },
  briefings: telegram && { directory, jobs: queue, clock },
  booking: recall &&
    voice && {
      ...voice,
      recall,
      invites: inviters,
      bots: createPgMeetingBots(db),
      assistants,
      refused: new Set(),
      clock,
    },
  oldJobs: [jobStore, jobs],
  crashedJobs: jobs,
  savedRuns: createPgAgentRunExpiry(workerDb),
  expiry: { directory: createPgExpiryDirectory(workerDb), write, exports: owedExports, clock },
  alerts: createWatch({
    health: createPgHealthStore(workerDb),
    send: connectAlerts(env, telegram),
    dailyCostUsd: env.ALERT_DAILY_COST_USD,
    clock,
  }),
  operations: {
    reconcile: createPgOperationReconcile(workerDb),
    operations,
    finders: {
      ...ownFinders,
      ...(calendarBooking === null ? {} : { book_meeting: calendarFinder(calendarBooking) }),
      ...(meetings === null ? {} : { join_meeting: joinFinder(meetings) }),
      ...(githubChanges === null ? {} : githubFinders(operations, githubChanges)),
    },
    clock,
  },
  clock,
};

logInfo('worker started', {
  extractor: extractor.version,
  agent: models.agent.version,
  pollMs: env.WORKER_POLL_MS,
  jobs: Object.keys(handlers).join(','),
});

const loops = scheduledLoops(schedule, env.WORKER_POLL_MS).map(repeat);

// Discord only speaks over its Gateway: the worker keeps it open and queues what it hears.
const gateway =
  discord && env.DISCORD_BOT_TOKEN
    ? listenToDiscord(env.DISCORD_BOT_TOKEN, { jobs: queue, clock })
    : null;

// ---- stopping ------------------------------------------------------------

/** Work cut off here is not lost: the next start goes on with it. */
async function stop(): Promise<void> {
  const working = [...loops.map((loop) => loop.stop()), gateway?.stop(), jobs.stop()];
  const finished = await finishedWithin(Promise.allSettled(working), FINISH_MS);
  // Traces go out even when a pass still holds a database connection.
  const closing = [watch?.shutdown(), db.destroy(), workerDb.destroy()];
  const closed = await finishedWithin(Promise.allSettled(closing), CLOSE_MS);
  logInfo('worker stopped', { finished, closed });
  process.exit(0);
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
