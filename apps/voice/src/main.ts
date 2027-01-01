import { answerQuestion, type Question } from '@eara/agent';
import { createRecallClient, meetingTimeIsUp } from '@eara/channels';
import { logError, logInfo } from '@eara/config';
import {
  createModels,
  createSpeechModels,
  logModelCalls,
  logModelFailures,
  readLlmEnv,
  readSpeechEnv,
  requireAgentPrices,
} from '@eara/llm';
import { createMemoryReader } from '@eara/memory';
import {
  createDatabase,
  createPgAgentOperations,
  createPgAssistantStore,
  createPgJobQueue,
  createPgModelUsage,
  createPgScopedStore,
} from '@eara/storage';
import { connectLangfuseFromEnv } from '@eara/telemetry';
import { buildAgent } from './agent.ts';
import { NAME } from './common/constants/name.ts';
import { createUnfinished } from './common/unfinished.ts';
import { readVoiceEnv } from './config/env.ts';
import { createAskWhoIsThere } from './confirm.ts';
import { startVoiceServer } from './server/routes.ts';
import { openMeeting } from './session/meeting.ts';

// Composition root: everything the voice app runs on is built and wired together here. One
// process, with one session per meeting. Settings are checked before anything listens.

/** Together under the ten seconds that Docker and Railway allow. */
const FINISH_MS = 7_000;
const CLOSE_MS = 2_000;

const clock = { now: () => new Date() };
const ids = { uuid: () => crypto.randomUUID() };

// ---- settings ------------------------------------------------------------

const env = readVoiceEnv(process.env);
const llmEnv = readLlmEnv(process.env);
requireAgentPrices(llmEnv);
const speechEnv = readSpeechEnv(process.env);
const watch = connectLangfuseFromEnv(env);

// ---- database ------------------------------------------------------------

const db = createDatabase(env.DATABASE_URL, {
  onConnectionLost: (code) => logError('database connection lost', { code }),
});

// ---- models --------------------------------------------------------------

const usage = createPgModelUsage(db, clock, () => logError('model usage not saved'));
const watchers = [watch?.telemetry ?? null, usage];
const models = await createModels(
  llmEnv,
  logModelCalls(...watchers),
  logModelFailures(...watchers),
);
const { transcriber, speaker } = createSpeechModels(speechEnv);

// ---- meetings ------------------------------------------------------------

const reader = createMemoryReader({
  scopedStore: createPgScopedStore(db),
  embedder: models.embedder,
  clock,
});

const telemetry = watch?.telemetry ?? null;
const answering = {
  agent: buildAgent(env, { db, models, reader, telemetry, clock, ids }),
  assistants: createPgAssistantStore(db),
};

const recall = createRecallClient({
  apiKey: env.RECALL_API_KEY,
  region: env.RECALL_REGION,
  fetch,
});

/** What Eara works on in the background of every meeting. */
const unfinished = createUnfinished();

const meeting = {
  botName: NAME,
  reader,
  addressChecker: models.addressChecker,
  voiceAnswerer: models.voiceAnswerer,
  askAgent: (question: Question) => unfinished.add(answerQuestion(answering, question)),
  askWhoIsThere: createAskWhoIsThere({
    jobs: createPgJobQueue(db, ids),
    operations: createPgAgentOperations(db),
    clock,
    ids,
    log: logInfo,
  }),
  transcriber,
  speaker,
  sendChat: recall.sendChat,
  leave: recall.leave,
  timeIsUp: (workspaceId: string) => {
    const now = clock.now();
    const limit = { recall, dailyMinutes: env.DAILY_MEETING_MINUTES_PER_COMPANY };
    return meetingTimeIsUp(limit, workspaceId, now, now);
  },
  log: logInfo,
  ...(watch === null ? {} : { telemetry: watch.telemetry }),
};

// ---- the server ----------------------------------------------------------

const server = await startVoiceServer({
  port: env.VOICE_PORT,
  sessionSecret: env.VOICE_SESSION_SECRET,
  now: clock.now,
  openMeeting: (session) => openMeeting({ ...meeting, session }),
});
logInfo('voice worker listening', { port: server.port });

/**
 * Meetings first, so nothing new is asked. What Eara said it would do is finished before the database
 * goes: a message someone said yes to, or a note.
 */
async function stop(): Promise<void> {
  setTimeout(() => process.exit(0), FINISH_MS + CLOSE_MS).unref();
  await server.close();
  logInfo('voice worker stopping', { unfinished: await unfinished.end(FINISH_MS) });
  await Promise.all([db.destroy(), watch?.shutdown()]);
}
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
