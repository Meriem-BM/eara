import { createRecallClient } from '@eara/channels';
import { createModels, createSpeechModels, readLlmEnv, readSpeechEnv } from '@eara/llm';
import { createMemoryReader } from '@eara/memory';
import { createDatabase, createPgScopedStore } from '@eara/storage';
import { readVoiceEnv } from './config/env.ts';
import { startVoiceServer } from './server/routes.ts';
import { openMeeting } from './session/meeting.ts';

// Composition root of the voice worker: one process, one session per meeting.
// Env and prompts are checked before anything listens: bad config stops startup.
const env = readVoiceEnv(process.env);
const models = await createModels(readLlmEnv(process.env));
const speech = createSpeechModels(readSpeechEnv(process.env));
const reader = createMemoryReader({
  scopedStore: createPgScopedStore(createDatabase(env.DATABASE_URL)),
  embedder: models.embedder,
  // Planning on the voice model: the default planner took 1.4–3 s, too long to stay silent.
  planner: models.voicePlanner,
  answerer: models.answerer,
  clock: { now: () => new Date() },
  ids: { uuid: () => crypto.randomUUID() },
});
const recall = createRecallClient({ apiKey: env.RECALL_API_KEY, region: env.RECALL_REGION, fetch });

// Ids, kinds and timings only: never what anyone said.
const log = (msg: string, fields: Record<string, string | number | boolean> = {}) => {
  console.log(JSON.stringify({ level: 'info', msg, ...fields }));
};

const server = await startVoiceServer({
  port: env.VOICE_PORT,
  sessionSecret: env.VOICE_SESSION_SECRET,
  now: () => new Date(),
  openMeeting: (session) =>
    openMeeting({
      session,
      botName: 'Eara',
      reader,
      addressChecker: models.addressChecker,
      voiceAnswerer: models.voiceAnswerer,
      transcriber: speech.transcriber,
      speaker: speech.speaker,
      sendChat: (botId, message) => recall.sendChat(botId, message),
      log,
    }),
});
log('voice worker listening', { port: server.port });
