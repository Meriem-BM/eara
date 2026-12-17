import { createAgent } from '@eara/agent';
import {
  createCalendarReader,
  createGoogleClient,
  createRecallClient,
  createResendClient,
  createTelegramClient,
} from '@eara/channels';
import { createModels, readLlmEnv } from '@eara/llm';
import { createMemoryReader, createMemoryWriter } from '@eara/memory';
import {
  createAgentLog,
  createDatabase,
  createPgAssistantDirectory,
  createPgAssistantStore,
  createPgCalendarAccounts,
  createPgConnectionDirectory,
  createPgJobQueue,
  createPgMeetingBots,
  createPgMeetingInviteDirectory,
  createPgMeetingInvites,
  createPgMemberDirectory,
  createPgScopedStore,
} from '@eara/storage';
import { createPgInboundQueue, createPgJobStore, createPgSystemStore } from '@eara/storage/system';
import { queueBriefings } from './briefing/run.ts';
import { readWorkerEnv } from './config/env.ts';
import { createJobHandlers } from './jobs/handlers.ts';
import { runJobs } from './jobs/runner.ts';
import { logError, logInfo } from './log.ts';
import { runOnce } from './loop.ts';
import { bookMeetings } from './meetings/book.ts';

// Composition root of the worker: turns buffered chat and email into memory, runs
// the work webhooks queue (replies, finished meetings) and the daily briefings.
// Rows stay locked while a thread is drained; a job is claimed by one worker.
const env = readWorkerEnv(process.env);
const models = await createModels(readLlmEnv(process.env));
const db = createDatabase(env.DATABASE_URL);
const workerDb = createDatabase(env.DATABASE_WORKER_URL);

const clock = { now: () => new Date() };
const ids = { uuid: () => crypto.randomUUID() };
const scopedStore = createPgScopedStore(db);
const write = createMemoryWriter({
  scopedStore,
  systemStore: createPgSystemStore(workerDb),
  embedder: models.embedder,
  extractor: models.extractor,
  resolver: models.resolver,
  clock,
  ids,
});
const read = createMemoryReader({
  scopedStore,
  embedder: models.embedder,
  planner: models.planner,
  answerer: models.answerer,
  clock,
  ids,
});
const directory = createPgAssistantDirectory(db);

const deps = {
  queue: createPgInboundQueue(workerDb),
  write,
  clock,
  limits: { quietMs: env.CHAT_QUIET_MS, maxBatch: env.CHAT_MAX_BATCH },
};

/** Members' calendars for briefings and private questions, when Google is set up. */
const calendar =
  env.GOOGLE_CLIENT_ID === undefined ||
  env.GOOGLE_CLIENT_SECRET === undefined ||
  env.GOOGLE_REDIRECT_URL === undefined ||
  env.CALENDAR_TOKEN_KEY === undefined
    ? null
    : createCalendarReader({
        accounts: createPgCalendarAccounts(db, Buffer.from(env.CALENDAR_TOKEN_KEY, 'base64')),
        assistants: createPgAssistantStore(db),
        google: createGoogleClient({
          clientId: env.GOOGLE_CLIENT_ID,
          clientSecret: env.GOOGLE_CLIENT_SECRET,
          redirectUrl: env.GOOGLE_REDIRECT_URL,
          fetch,
        }),
        clock,
      });
const handlers = createJobHandlers({
  write,
  read,
  agent:
    env.ASK_ENGINE === 'agent'
      ? createAgent({
          model: models.agent,
          reader: read,
          log: createAgentLog(db),
          clock,
          ids,
          ...(calendar === null ? {} : { calendar }),
        })
      : null,
  calendar,
  clock,
  assistants: createPgAssistantStore(db),
  directory,
  members: createPgMemberDirectory(db),
  connections: createPgConnectionDirectory(db),
  emailAsk: models.emailAsk,
  invites: createPgMeetingInvites(db),
  inviters: createPgMeetingInviteDirectory(db),
  telegram:
    env.TELEGRAM_BOT_TOKEN === undefined
      ? null
      : createTelegramClient({ token: env.TELEGRAM_BOT_TOKEN, fetch }),
  resend:
    env.RESEND_API_KEY === undefined
      ? null
      : createResendClient({ apiKey: env.RESEND_API_KEY, fetch }),
  recall:
    env.RECALL_API_KEY === undefined || env.RECALL_REGION === undefined
      ? null
      : createRecallClient({ apiKey: env.RECALL_API_KEY, region: env.RECALL_REGION, fetch }),
});
const jobs = { store: createPgJobStore(workerDb), handlers, clock };
/** Invited meetings get bots once Recall and the voice worker are both set up. */
const booking =
  env.RECALL_API_KEY === undefined ||
  env.RECALL_REGION === undefined ||
  env.VOICE_PAGE_URL === undefined ||
  env.VOICE_REALTIME_URL === undefined ||
  env.VOICE_SESSION_SECRET === undefined
    ? null
    : {
        invites: createPgMeetingInviteDirectory(db),
        bots: createPgMeetingBots(db),
        assistants: createPgAssistantStore(db),
        recall: createRecallClient({
          apiKey: env.RECALL_API_KEY,
          region: env.RECALL_REGION,
          fetch,
        }),
        voice: { pageUrl: env.VOICE_PAGE_URL, realtimeUrl: env.VOICE_REALTIME_URL },
        sessionSecret: env.VOICE_SESSION_SECRET,
        clock,
      };
const jobQueue = createPgJobQueue(db, ids);
/** Settled jobs are kept this long, past every redelivery of their event. */
const KEEP_SETTLED_MS = 14 * 24 * 60 * 60_000;

let stopping = false;
const timers: { drain?: NodeJS.Timeout; jobs?: NodeJS.Timeout } = {};
/** The pass running now, so a shutdown lets it finish before closing the database. */
const running = new Set<Promise<void>>();

const errorName = (error: unknown) => (error instanceof Error ? error.name : 'unknown');

/** Drains quiet threads, queues the briefings that are due, removes old settled jobs. */
async function drainTick(): Promise<void> {
  const started = Date.now();
  try {
    const result = await runOnce(deps);
    if (result.threads > 0) logInfo('worker tick', { ...result, ms: Date.now() - started });
    if (handlers.briefing !== undefined) {
      const queued = await queueBriefings({ directory, jobs: jobQueue, clock });
      if (queued > 0) logInfo('briefings queued', { queued });
    }
    if (booking !== null) {
      const bookings = await bookMeetings(booking);
      if (bookings.booked + bookings.removed > 0) logInfo('meeting bots', bookings);
    }
    const pruned = await jobs.store.prune(new Date(clock.now().getTime() - KEEP_SETTLED_MS));
    if (pruned > 0) logInfo('jobs pruned', { pruned });
  } catch (error) {
    // The edge: a tick that fails (the database is down) is logged and tried again.
    logError('worker tick failed', { error: errorName(error) });
  } finally {
    if (!stopping) timers.drain = setTimeout(() => track(drainTick()), env.WORKER_POLL_MS);
  }
}

/** Runs queued work; straight on to the next pass while there is more. */
async function jobTick(): Promise<void> {
  let busy = false;
  try {
    const result = await runJobs(jobs);
    busy = result.done + result.retried + result.failed > 0;
  } catch (error) {
    logError('job pass failed', { error: errorName(error) });
  } finally {
    if (!stopping) {
      timers.jobs = setTimeout(() => track(jobTick()), busy ? 0 : env.WORKER_JOB_POLL_MS);
    }
  }
}

function track(pass: Promise<void>): void {
  running.add(pass);
  void pass.finally(() => running.delete(pass));
}

logInfo('worker started', {
  extractor: models.extractor.version,
  pollMs: env.WORKER_POLL_MS,
  jobPollMs: env.WORKER_JOB_POLL_MS,
  jobs: Object.keys(handlers).join(','),
});
track(drainTick());
track(jobTick());

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopping = true;
    clearTimeout(timers.drain);
    clearTimeout(timers.jobs);
    // A job cut off here is not lost: its lease runs out and it is claimed again.
    void Promise.allSettled([...running]).then(() =>
      Promise.all([db.destroy(), workerDb.destroy()]),
    );
  });
}
