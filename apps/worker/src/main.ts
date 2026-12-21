import { createAgent } from '@eara/agent';
import { createCalendarBooking, createCalendarReader } from '@eara/channels';
import { logInfo } from '@eara/config';
import { createModels, logModelCalls, readLlmEnv } from '@eara/llm';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createAgentLog,
  createAgentOperations,
  createDatabase,
  createPgAssistantDirectory,
  createPgAssistantStore,
  createPgConnectionDirectory,
  createPgJobQueue,
  createPgMeetingBots,
  createPgMeetingInviteDirectory,
  createPgMeetingInvites,
  createPgMemberDirectory,
  createPgScopedStore,
  createPgTeamStore,
} from '@eara/storage';
import {
  createAgentRunExpiry,
  createOperationReconcile,
  createPgInboundQueue,
  createPgJobStore,
  createPgSystemStore,
} from '@eara/storage/system';
import { connectLangfuseFromEnv } from '@eara/telemetry';
import type { JobRunnerDeps } from './common/types/jobs.ts';
import type { ScheduleDeps } from './common/types/schedule.ts';
import { readWorkerEnv } from './config/env.ts';
import { connectCalendar } from './integrations/calendar.ts';
import { connectDiscord, listenToDiscord } from './integrations/discord.ts';
import { connectRecall, voiceConfig } from './integrations/recall.ts';
import { connectResend } from './integrations/resend.ts';
import { connectSlack } from './integrations/slack.ts';
import { connectTelegram } from './integrations/telegram.ts';
import { createHandlers } from './jobs/handlers.ts';
import { runJobs } from './jobs/runner.ts';
import { calendarFinder } from './schedule/operations.ts';
import { repeat } from './schedule/repeat.ts';
import { scheduledLoops } from './schedule/schedule.ts';

// A loop for each scheduled task (quiet chats into memory, briefings, meeting bots, old
// jobs) and one for the jobs webhooks queue (replies, finished meetings). Settings and
// prompts are checked before any starts.
const env = readWorkerEnv(process.env);
const watch = connectLangfuseFromEnv(env);
const models = await createModels(readLlmEnv(process.env), logModelCalls(watch?.telemetry ?? null));

const db = createDatabase(env.DATABASE_URL);
const workerDb = createDatabase(env.DATABASE_WORKER_URL);
const clock = { now: () => new Date() };
const ids = { uuid: () => crypto.randomUUID() };
const assistants = createPgAssistantStore(db);
const directory = createPgAssistantDirectory(db);
const inviters = createPgMeetingInviteDirectory(db);
const jobStore = createPgJobStore(workerDb);

// Outside services: null until their settings are there.
const telegram = connectTelegram(env);
const resend = connectResend(env);
const recall = connectRecall(env);
const slack = connectSlack(env, db);
const discord = connectDiscord(env);
const voice = voiceConfig(env);
const google = connectCalendar(env, db);
const calendarDeps = google && {
  ...google,
  assistants,
  clock,
  team: createPgTeamStore(db),
  assistantAddress: resend?.address ?? null,
};
const calendar = calendarDeps && createCalendarReader(calendarDeps);
const calendarBooking = calendarDeps && createCalendarBooking(calendarDeps);

// Memory, and who answers questions from it.
const { embedder, extractor, resolver, planner, answerer } = models;
const scopedStore = createPgScopedStore(db);
const systemStore = createPgSystemStore(workerDb);
const write = createMemoryWriter({
  scopedStore,
  systemStore,
  embedder,
  extractor,
  resolver,
  clock,
  ids,
});
const agentLog = createAgentLog(db);
const read = createMemoryReader({ scopedStore, embedder, planner, answerer, clock, ids });
const agent =
  env.ASK_ENGINE === 'agent'
    ? createAgent({
        model: models.agent,
        replies: models.replies,
        instructions: models.instructions,
        reader: read,
        log: agentLog,
        operations: createAgentOperations(db),
        clock,
        ids,
        ...(calendar === null ? {} : { calendar }),
        ...(calendarBooking === null ? {} : { booking: calendarBooking }),
        ...(watch === null ? {} : { telemetry: watch.telemetry }),
      })
    : null;

const schedule: ScheduleDeps = {
  inbox: {
    queue: createPgInboundQueue(workerDb),
    write,
    clock,
    limits: { quietMs: env.CHAT_QUIET_MS, maxBatch: env.CHAT_MAX_BATCH },
  },
  briefings: telegram && { directory, jobs: createPgJobQueue(db, ids), clock },
  booking: recall &&
    voice && {
      ...voice,
      recall,
      invites: inviters,
      bots: createPgMeetingBots(db),
      assistants,
      clock,
    },
  jobs: jobStore,
  savedRuns: createAgentRunExpiry(workerDb),
  operations: agent && {
    reconcile: createOperationReconcile(workerDb),
    operations: createAgentOperations(db),
    finders: calendarBooking === null ? {} : { book_meeting: calendarFinder(calendarBooking) },
    clock,
  },
  clock,
};

const jobs: JobRunnerDeps = {
  store: jobStore,
  handlers: createHandlers({
    telegram,
    email: resend,
    recall,
    slack,
    discord,
    calendar,
    write,
    read,
    agent,
    agentLog,
    telemetry: watch?.telemetry ?? null,
    assistants,
    directory,
    members: createPgMemberDirectory(db),
    connections: createPgConnectionDirectory(db),
    emailAsk: models.emailAsk,
    invites: createPgMeetingInvites(db),
    inviters,
    clock,
  }),
  clock,
};

logInfo('worker started', {
  extractor: extractor.version,
  pollMs: env.WORKER_POLL_MS,
  jobPollMs: env.WORKER_JOB_POLL_MS,
  jobs: Object.keys(jobs.handlers).join(','),
});

const loops = [
  ...scheduledLoops(schedule, env.WORKER_POLL_MS).map(repeat),
  repeat({
    name: 'jobs',
    everyMs: env.WORKER_JOB_POLL_MS,
    pass: async () => {
      const { done, retried, failed } = await runJobs(jobs);
      return done + retried + failed > 0;
    },
  }),
];

// Discord only speaks over its Gateway: the worker keeps it open and queues what it hears.
const gateway =
  discord && env.DISCORD_BOT_TOKEN
    ? listenToDiscord(env.DISCORD_BOT_TOKEN, { jobs: createPgJobQueue(db, ids), clock })
    : null;

/** A job cut off here is not lost: its lease runs out and it is claimed again. */
async function stop(): Promise<void> {
  await Promise.all([...loops.map((loop) => loop.stop()), gateway?.stop()]);
  await Promise.all([db.destroy(), workerDb.destroy(), watch?.shutdown()]);
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
