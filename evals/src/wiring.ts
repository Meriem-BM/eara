import type { AnswerInput, QueryPlan, RetrievedItem } from '@eara/core';
import { readDbEnv } from '@eara/db/env';
import {
  createEvalJudge,
  createModels,
  type Judge,
  type ModelCallLog,
  readLlmEnv,
} from '@eara/llm';
import {
  createMemoryReader,
  createMemoryWriter,
  type MemoryReader,
  type MemoryWriter,
} from '@eara/memory';
import { createDatabase, createPgScopedStore } from '@eara/storage';
import { createPgSystemStore } from '@eara/storage/system';

// The evals' composition root, the only evals file allowed to wire the system store
// (see .dependency-cruiser.cjs). Same adapters as apps/api/src/main.ts, plus three
// things only an eval needs: a clock it can move, a record of what the answerer was
// shown, and a log of every model call for cost.

export interface EvalClock {
  now(): Date;
  set(date: Date): void;
}

export interface ModelVersions {
  extractor: string;
  resolver: string;
  embedder: string;
  planner: string;
  answerer: string;
}

export interface EvalWiring {
  write: MemoryWriter;
  read: MemoryReader;
  /** Adapter versions, saved with results and part of the ingest cache key. */
  versions: ModelVersions;
  judge: Judge;
  clock: EvalClock;
  adminUrl: string;
  /** The items the answerer saw in the last ask; empty when it wasn't called. */
  takeShownItems(): RetrievedItem[];
  /** The plan of the last ask; null when the planner wasn't called. */
  takePlan(): QueryPlan | null;
  /** Model calls since the last take. */
  takeModelCalls(): ModelCallLog[];
  close(): Promise<void>;
}

export async function wireEval(env: NodeJS.ProcessEnv): Promise<EvalWiring> {
  const dbEnv = readDbEnv();
  const llmEnv = readLlmEnv(env);
  let calls: ModelCallLog[] = [];
  const logCall = (entry: ModelCallLog) => {
    calls.push(entry);
  };
  const [models, judge] = await Promise.all([
    createModels(llmEnv, logCall),
    createEvalJudge(llmEnv, logCall),
  ]);

  let current = new Date();
  const clock: EvalClock = {
    now: () => current,
    set: (date) => {
      current = date;
    },
  };
  let shown: RetrievedItem[] = [];
  let lastPlan: QueryPlan | null = null;
  const planner = {
    version: models.planner.version,
    plan: async (question: string, now: Date) => {
      lastPlan = await models.planner.plan(question, now);
      return lastPlan;
    },
  };
  const answerer = {
    version: models.answerer.version,
    answer: (input: AnswerInput) => {
      shown = input.items;
      return models.answerer.answer(input);
    },
  };

  const db = createDatabase(dbEnv.DATABASE_URL);
  const workerDb = createDatabase(dbEnv.DATABASE_WORKER_URL);
  const scopedStore = createPgScopedStore(db);
  const ids = { uuid: () => crypto.randomUUID() };

  return {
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
      planner,
      answerer,
      clock,
      ids,
    }),
    versions: {
      extractor: models.extractor.version,
      resolver: models.resolver.version,
      embedder: models.embedder.version,
      planner: models.planner.version,
      answerer: models.answerer.version,
    },
    judge,
    clock,
    adminUrl: dbEnv.DATABASE_ADMIN_URL,
    takeShownItems: () => {
      const items = shown;
      shown = [];
      return items;
    },
    takePlan: () => {
      const taken = lastPlan;
      lastPlan = null;
      return taken;
    },
    takeModelCalls: () => {
      const taken = calls;
      calls = [];
      return taken;
    },
    close: async () => {
      await Promise.all([db.destroy(), workerDb.destroy()]);
    },
  };
}
