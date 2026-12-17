import { createRecallClient } from '@eara/channels';
import { logInfo } from '@eara/config';
import { createModels, createSpeechModels, readLlmEnv, readSpeechEnv } from '@eara/llm';
import { createMemoryReader } from '@eara/memory';
import { createDatabase, createPgScopedStore } from '@eara/storage';
import { NAME } from './common/constants/words.ts';
import { readVoiceEnv } from './config/env.ts';
import { startVoiceServer } from './server/routes.ts';
import { openMeeting } from './session/meeting.ts';

// Composition root of the voice worker: one process, one session per meeting.
const env = readVoiceEnv(process.env);
const models = await createModels(readLlmEnv(process.env));
const { transcriber, speaker } = createSpeechModels(readSpeechEnv(process.env));

const clock = { now: () => new Date() };
const ids = { uuid: () => crypto.randomUUID() };
const db = createDatabase(env.DATABASE_URL);

const reader = createMemoryReader({
  scopedStore: createPgScopedStore(db),
  embedder: models.embedder,
  // The default planner takes 1.4–3 s: too long to stay silent in a meeting.
  planner: models.voicePlanner,
  answerer: models.answerer,
  clock,
  ids,
});

const recall = createRecallClient({
  apiKey: env.RECALL_API_KEY,
  region: env.RECALL_REGION,
  fetch,
});

const meeting = {
  botName: NAME,
  reader,
  addressChecker: models.addressChecker,
  voiceAnswerer: models.voiceAnswerer,
  transcriber,
  speaker,
  sendChat: recall.sendChat,
  log: logInfo,
};

const server = await startVoiceServer({
  port: env.VOICE_PORT,
  sessionSecret: env.VOICE_SESSION_SECRET,
  now: clock.now,
  openMeeting: (session) => openMeeting({ ...meeting, session }),
});
logInfo('voice worker listening', { port: server.port });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    // Meetings first: they read from the database until they close.
    void server.close().then(() => db.destroy());
  });
}
