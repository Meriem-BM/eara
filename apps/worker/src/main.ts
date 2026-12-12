import { createModels, readLlmEnv } from '@eara/llm';
import { createMemoryWriter } from '@eara/memory';
import { createDatabase, createPgScopedStore } from '@eara/storage';
import { createPgInboundQueue, createPgSystemStore } from '@eara/storage/system';
import { readWorkerEnv } from './config/env.ts';
import { logError, logInfo } from './log.ts';
import { runOnce } from './loop.ts';

// Composition root of the worker: turns buffered chat and email into memory.
// One process polls; rows stay locked while a thread is drained.
const env = readWorkerEnv(process.env);
const models = await createModels(readLlmEnv(process.env));
const db = createDatabase(env.DATABASE_URL);
const workerDb = createDatabase(env.DATABASE_WORKER_URL);

const deps = {
  queue: createPgInboundQueue(workerDb),
  write: createMemoryWriter({
    scopedStore: createPgScopedStore(db),
    systemStore: createPgSystemStore(workerDb),
    embedder: models.embedder,
    extractor: models.extractor,
    resolver: models.resolver,
    clock: { now: () => new Date() },
    ids: { uuid: () => crypto.randomUUID() },
  }),
  clock: { now: () => new Date() },
  limits: { quietMs: env.CHAT_QUIET_MS, maxBatch: env.CHAT_MAX_BATCH },
};

let stopping = false;
let timer: NodeJS.Timeout | undefined;

async function tick(): Promise<void> {
  const started = Date.now();
  try {
    const result = await runOnce(deps);
    if (result.threads > 0) logInfo('worker tick', { ...result, ms: Date.now() - started });
  } catch (error) {
    // The edge: a tick that fails (the database is down) is logged and tried again.
    logError('worker tick failed', { error: error instanceof Error ? error.name : 'unknown' });
  } finally {
    if (!stopping) timer = setTimeout(() => void tick(), env.WORKER_POLL_MS);
  }
}

logInfo('worker started', { extractor: models.extractor.version, pollMs: env.WORKER_POLL_MS });
void tick();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stopping = true;
    clearTimeout(timer);
    void Promise.all([db.destroy(), workerDb.destroy()]);
  });
}
